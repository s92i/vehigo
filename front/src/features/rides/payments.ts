import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import Ride, { type IRide } from "@/models/ride.model";
import { RideError } from "./server";

export function onlinePaymentAvailable() {
  try {
    const url = new URL(process.env.CHECKOUT_APP_URL || "");
    return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET
      && (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)));
  } catch { return false; }
}

export function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) throw new RideError("Online payment is currently unavailable. Please choose cash.", 503);
  return new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 });
}

export function amountInCents(amount?: number) {
  const cents = Math.round((amount ?? NaN) * 100);
  if (!Number.isSafeInteger(cents) || cents < 50 || cents > 99999999) {
    throw new RideError("This fare cannot be paid online. Please choose cash.");
  }
  return cents;
}

async function savedRide(id: string) {
  const ride = await Ride.findById(id).lean();
  if (!ride) throw new RideError("Trip not found.", 404);
  return ride;
}

// An attempt is persisted before contacting Stripe. Concurrent requests and retries
// therefore recover the same session, including a timeout before its ID was saved.
async function sessionFor(ride: IRide) {
  const stripe = stripeClient();
  if (ride.stripeSessionId) return stripe.checkout.sessions.retrieve(ride.stripeSessionId);
  if (!ride.paymentAttempt) throw new RideError("No online payment is in progress.", 409);
  // Stripe can prune idempotency keys after 24 hours. Never recreate an uncertain
  // old attempt: it must be recovered by the operator from Stripe metadata.
  if (ride.paymentAttemptAt && Date.now() - new Date(ride.paymentAttemptAt).getTime() > 23 * 60 * 60 * 1000) {
    throw new RideError("This payment needs support review before you can try again. Your trip reference can be found in My trips.", 409);
  }
  const origin = new URL(process.env.CHECKOUT_APP_URL!).origin;
  const returnUrl = `${origin}/user/checkout?rideId=${ride._id}`;
  const session = await stripe.checkout.sessions.create({
    mode: "payment", payment_method_types: ["card"],
    adaptive_pricing: { enabled: false },
    client_reference_id: String(ride._id),
    metadata: { rideId: String(ride._id), attempt: ride.paymentAttempt },
    line_items: [{ quantity: 1, price_data: {
      currency: "usd", unit_amount: amountInCents(ride.paymentAmount),
      product_data: { name: "Vehigo trip fare", description: "Base fare and route distance. Waiting and additional charges are settled separately." },
    } }],
    success_url: `${returnUrl}&payment=returned`, cancel_url: `${returnUrl}&payment=cancelled`,
  }, { idempotencyKey: `vehigo-checkout-${ride.paymentAttempt}` });
  await Ride.updateOne({ _id: ride._id, paymentAttempt: ride.paymentAttempt }, { $set: { stripeSessionId: session.id } });
  return session;
}

export async function reconcilePayment(id: string) {
  let ride = await savedRide(id);
  if (ride.paymentMethod !== "card" || !ride.paymentAttempt || ride.paymentStatus === "refunded") return ride;
  if (ride.paymentStatus === "paid" && ride.status !== "cancelled") return ride;
  let session = await sessionFor(ride);
  if (session.metadata?.rideId !== id || session.metadata?.attempt !== ride.paymentAttempt
    || session.currency !== "usd" || session.amount_total !== amountInCents(ride.paymentAmount)) {
    throw new RideError("Payment details could not be verified. Please try again.", 409);
  }
  // Check current trip state, since a cancellation may race the provider response.
  ride = await savedRide(id);
  if (ride.paymentAttempt !== session.metadata?.attempt) return ride;
  if (ride.status === "cancelled" && session.status === "open") {
    try { session = await stripeClient().checkout.sessions.expire(session.id); }
    catch { session = await stripeClient().checkout.sessions.retrieve(session.id); }
    if (session.status === "open") throw new RideError("Your trip is cancelled. Payment cancellation is still being processed.", 503);
  }
  if (session.payment_status === "paid") {
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (!intent) throw new RideError("Your payment is still being verified.", 409);
    await Ride.updateOne({ _id: id, paymentAttempt: ride.paymentAttempt, paymentStatus: { $nin: ["paid", "refund_pending", "refunded"] } }, {
      $set: { paymentStatus: "paid", stripePaymentIntent: intent, paidAt: new Date(), checkoutConfirmedAt: new Date() },
    });
    ride = await savedRide(id);
    if (ride.status === "cancelled" && ride.paymentStatus !== "refunded") {
      await Ride.updateOne({ _id: id, paymentStatus: { $ne: "refunded" } }, { $set: { paymentStatus: "refund_pending", stripePaymentIntent: intent } });
      const stripe = stripeClient();
      const refund = ride.stripeRefundId
        ? await stripe.refunds.retrieve(ride.stripeRefundId)
        : await stripe.refunds.create({ payment_intent: intent }, { idempotencyKey: `vehigo-refund-${session.id}` });
      await Ride.updateOne({ _id: id, paymentStatus: { $ne: "refunded" } }, { $set: {
        stripeRefundId: refund.id, paymentStatus: refund.status === "succeeded" ? "refunded" : "refund_pending",
      } });
    }
  } else if (session.status === "expired") {
    await Ride.updateOne({ _id: id, paymentAttempt: ride.paymentAttempt, paymentStatus: { $in: ["pending", "refund_pending"] } }, {
      $set: { paymentStatus: "unpaid" }, $unset: { paymentAttempt: 1, paymentAttemptAt: 1, stripeSessionId: 1 },
    });
  }
  return savedRide(id);
}

export async function confirmCheckout(ride: IRide, method: "cash" | "card") {
  const id = String(ride._id);
  if (ride.paymentMethod === "card" && ride.paymentAttempt) ride = await reconcilePayment(id);
  if (!["accepted", "completed"].includes(ride.status)) throw new RideError("Checkout is available after a partner accepts your trip.", 409);
  if (!Number.isFinite(ride.estimatedFare) || ride.estimatedFare! < 0) throw new RideError("Your fare is not available yet. Please refresh.", 409);
  if (ride.checkoutConfirmedAt) return { ride };

  if (method === "cash") {
    if (ride.paymentAttempt) {
      const session = await sessionFor(ride);
      if (session.status === "open") {
        try { await stripeClient().checkout.sessions.expire(session.id); }
        catch { /* Reconcile a payment that completed while cash was selected. */ }
      }
      ride = await reconcilePayment(id);
      if (ride.checkoutConfirmedAt) return { ride };
      if (ride.paymentAttempt) throw new RideError("Online payment is still processing. Please try again before choosing cash.", 409);
    }
    const updated = await Ride.findOneAndUpdate({ _id: id, status: { $in: ["accepted", "completed"] }, checkoutConfirmedAt: { $exists: false }, paymentAttempt: { $exists: false } }, {
      $set: { paymentMethod: "cash", paymentStatus: "unpaid", paymentAmount: ride.estimatedFare, checkoutConfirmedAt: new Date() },
    }, { returnDocument: "after", runValidators: true }).lean();
    if (!updated) throw new RideError("Your trip changed. Refresh to see its payment status.", 409);
    return { ride: updated };
  }

  if (!onlinePaymentAvailable()) throw new RideError("Online payment is currently unavailable. Please choose cash.", 503);
  amountInCents(ride.estimatedFare);
  if (!ride.paymentAttempt) {
    await Ride.updateOne({ _id: id, status: { $in: ["accepted", "completed"] }, checkoutConfirmedAt: { $exists: false }, paymentAttempt: { $exists: false } }, {
      $set: { paymentMethod: "card", paymentStatus: "pending", paymentAmount: ride.estimatedFare, paymentAttempt: randomUUID(), paymentAttemptAt: new Date() },
    });
    ride = await savedRide(id);
    if (ride.checkoutConfirmedAt) return { ride };
    if (!ride.paymentAttempt) throw new RideError("Your trip changed. Please refresh.", 409);
  }
  const session = await sessionFor(ride);
  const latest = await savedRide(id);
  if (latest.status === "cancelled") {
    await reconcilePayment(id);
    throw new RideError("This trip was cancelled.", 409);
  }
  if (session.status !== "open" || !session.url) return { ride: await reconcilePayment(id) };
  return { ride: latest, url: session.url };
}
