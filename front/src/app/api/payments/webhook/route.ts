import { isValidObjectId } from "mongoose";
import connectDb from "@/lib/db";
import Ride from "@/models/ride.model";
import { reconcilePayment, stripeClient } from "@/features/rides/payments";

export const runtime = "nodejs";
export async function POST(request: Request) {
  if (!process.env.STRIPE_WEBHOOK_SECRET || !process.env.STRIPE_SECRET_KEY) return Response.json({ message: "Payments unavailable." }, { status: 503 });
  let event;
  try {
    event = stripeClient().webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") || "", process.env.STRIPE_WEBHOOK_SECRET);
  } catch { return Response.json({ message: "Invalid webhook signature." }, { status: 400 }); }
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
      const session = event.data.object;
      const id = session.metadata?.rideId;
      if (id && isValidObjectId(id)) {
        await connectDb();
        const ride = await Ride.findOne({ _id: id, paymentAttempt: session.metadata?.attempt }).lean();
        if (ride) await reconcilePayment(id);
      }
    }
    if (event.type === "refund.updated" || event.type === "refund.created" || event.type === "refund.failed") {
      await connectDb();
      const refund = event.data.object;
      const intent = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id;
      if (intent) {
        await Ride.updateOne({ stripePaymentIntent: intent, stripeRefundId: refund.id, status: "cancelled", paymentStatus: { $ne: "refunded" } }, {
          $set: { paymentStatus: refund.status === "succeeded" ? "refunded" : "refund_pending" },
        });
      }
    }
    return Response.json({ received: true });
  } catch (error) {
    console.error("[payments] Webhook reconciliation failed", error);
    return Response.json({ message: "Payment update pending. Retry delivery." }, { status: 503 });
  }
}
