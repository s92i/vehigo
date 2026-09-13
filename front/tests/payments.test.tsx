// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { IRide } from "@/models/ride.model";
import { amountInCents, confirmCheckout, onlinePaymentAvailable, reconcilePayment } from "@/features/rides/payments";
import { POST as webhook } from "@/app/api/payments/webhook/route";

const mocks = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), findUpdate: vi.fn(), create: vi.fn(), retrieve: vi.fn(), expire: vi.fn(), refund: vi.fn(), retrieveRefund: vi.fn(), event: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: {} }));
vi.mock("@/models/ride.model", () => ({ default: { findById: mocks.find, findOne: mocks.find, updateOne: mocks.update, findOneAndUpdate: mocks.findUpdate } }));
vi.mock("stripe", () => ({ default: class {
  checkout = { sessions: { create: mocks.create, retrieve: mocks.retrieve, expire: mocks.expire } };
  refunds = { create: mocks.refund, retrieve: mocks.retrieveRefund };
  webhooks = { constructEvent: mocks.event };
} }));
const id = "a".repeat(24);
let saved: Record<string, unknown>;
const asRide = () => structuredClone(saved) as unknown as IRide;
function matches(filter: Record<string, unknown>) {
  return Object.entries(filter).every(([key, expected]) => {
    if (expected && typeof expected === "object") {
      if ("$exists" in expected) return (saved[key] !== undefined) === expected.$exists;
      if ("$in" in expected) return (expected.$in as unknown[]).includes(saved[key]);
      if ("$nin" in expected) return !(expected.$nin as unknown[]).includes(saved[key]);
      if ("$ne" in expected) return saved[key] !== expected.$ne;
    }
    return saved[key] === expected;
  });
}
function update(filter: Record<string, unknown>, mutation: { $set?: Record<string, unknown>; $unset?: Record<string, unknown> }) {
  if (!matches(filter)) return { modifiedCount: 0 };
  Object.assign(saved, mutation.$set);
  for (const key of Object.keys(mutation.$unset || {})) delete saved[key];
  return { modifiedCount: 1 };
}
function session(overrides: Record<string, unknown> = {}) {
  return { id: "cs_test_example", status: "open", payment_status: "unpaid", currency: "usd", amount_total: 4500, metadata: { rideId: id, attempt: saved.paymentAttempt }, url: "https://checkout.stripe.com/c/pay/example", ...overrides };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_example");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_example");
  vi.stubEnv("CHECKOUT_APP_URL", "http://localhost:3000");
  saved = { _id: id, status: "accepted", estimatedFare: 45, vehicleType: "car", distanceKm: 12.5 };
  mocks.find.mockImplementation(() => ({ lean: async () => asRide() }));
  mocks.update.mockImplementation(async (filter, mutation) => update(filter, mutation));
  mocks.findUpdate.mockImplementation((filter, mutation) => ({ lean: async () => update(filter, mutation).modifiedCount ? asRide() : null }));
  mocks.create.mockImplementation(async () => session());
  mocks.retrieve.mockImplementation(async () => session());
  mocks.expire.mockImplementation(async () => {
    mocks.retrieve.mockImplementation(async () => session({ status: "expired" }));
    return session({ status: "expired" });
  });
  mocks.refund.mockResolvedValue({ id: "re_example", status: "succeeded" });
});
afterEach(() => vi.unstubAllEnvs());

describe("payment state and provider integration", () => {
  it("saves cash as unpaid and never contacts the provider", async () => {
    const result = await confirmCheckout(asRide(), "cash");
    expect(result.ride).toMatchObject({ paymentMethod: "cash", paymentStatus: "unpaid", paymentAmount: 45, checkoutConfirmedAt: expect.any(Date) });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(await confirmCheckout(asRide(), "card")).toEqual({ ride: result.ride });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("charges the saved USD amount and reuses a pending session", async () => {
    const first = await confirmCheckout(asRide(), "card");
    const second = await confirmCheckout(asRide(), "card");
    expect(first.url).toBe("https://checkout.stripe.com/c/pay/example");
    expect(second.url).toBe(first.url);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ adaptive_pricing: { enabled: false }, line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: 4500 } }] });
    expect(mocks.create.mock.calls[0][1]).toEqual({ idempotencyKey: `vehigo-checkout-${saved.paymentAttempt}` });
    expect(saved.paymentStatus).toBe("pending");
    expect(saved.checkoutConfirmedAt).toBeUndefined();
  });
  it("reuses the exact idempotency key after an uncertain provider timeout", async () => {
    mocks.create.mockRejectedValueOnce(new Error("timeout"));
    await expect(confirmCheckout(asRide(), "card")).rejects.toThrow("timeout");
    const key = mocks.create.mock.calls[0][1];
    await confirmCheckout(asRide(), "card");
    expect(mocks.create.mock.calls[1][1]).toEqual(key);
  });
  it("never recreates an uncertain payment once its idempotency window is too old", async () => {
    Object.assign(saved, { paymentMethod: "card", paymentStatus: "pending", paymentAttempt: "old-attempt", paymentAmount: 45, paymentAttemptAt: new Date(Date.now() - 24 * 60 * 60 * 1000) });
    await expect(confirmCheckout(asRide(), "card")).rejects.toThrow("support review");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not let an old expired-session response clear a newer payment attempt", async () => {
    await confirmCheckout(asRide(), "card");
    const previous = session({ status: "expired" });
    mocks.retrieve.mockImplementation(async () => { saved.paymentAttempt = "new-attempt"; return previous; });
    await reconcilePayment(id);
    expect(saved.paymentAttempt).toBe("new-attempt");
    expect(saved.paymentStatus).toBe("pending");
  });
  it("does not mark an unpaid return as paid and rejects mismatched provider amounts", async () => {
    await confirmCheckout(asRide(), "card");
    expect((await reconcilePayment(id)).paymentStatus).toBe("pending");
    mocks.retrieve.mockResolvedValue(session({ payment_status: "paid", amount_total: 1 }));
    await expect(reconcilePayment(id)).rejects.toThrow("could not be verified");
    expect(saved.paymentStatus).toBe("pending");
  });
  it("records a verified payment once and never creates a second session after payment", async () => {
    await confirmCheckout(asRide(), "card");
    mocks.retrieve.mockResolvedValue(session({ status: "complete", payment_status: "paid", payment_intent: "pi_example" }));
    const paid = await reconcilePayment(id);
    expect(paid).toMatchObject({ paymentStatus: "paid", stripePaymentIntent: "pi_example", checkoutConfirmedAt: expect.any(Date) });
    await confirmCheckout(asRide(), "card");
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it("expires online checkout before switching to cash", async () => {
    await confirmCheckout(asRide(), "card");
    await confirmCheckout(asRide(), "cash");
    expect(mocks.expire).toHaveBeenCalledWith("cs_test_example");
    expect(saved).toMatchObject({ paymentMethod: "cash", paymentStatus: "unpaid" });
    expect(saved.paymentAttempt).toBeUndefined();
  });
  it("handles payment completing while the rider switches to cash", async () => {
    await confirmCheckout(asRide(), "card");
    mocks.expire.mockImplementation(async () => {
      mocks.retrieve.mockResolvedValue(session({ status: "complete", payment_status: "paid", payment_intent: "pi_example" }));
      throw new Error("already complete");
    });
    const result = await confirmCheckout(asRide(), "cash");
    expect(result.ride.paymentStatus).toBe("paid");
    expect(result.ride.paymentMethod).toBe("card");
  });
  it("refunds a cancelled trip idempotently and does not refund again", async () => {
    await confirmCheckout(asRide(), "card");
    saved.status = "cancelled";
    mocks.retrieve.mockResolvedValue(session({ status: "complete", payment_status: "paid", payment_intent: "pi_example" }));
    expect((await reconcilePayment(id)).paymentStatus).toBe("refunded");
    await reconcilePayment(id);
    expect(mocks.refund).toHaveBeenCalledTimes(1);
    expect(mocks.refund).toHaveBeenCalledWith({ payment_intent: "pi_example" }, { idempotencyKey: "vehigo-refund-cs_test_example" });
  });
  it("keeps delayed refunds pending until provider confirmation", async () => {
    await confirmCheckout(asRide(), "card"); saved.status = "cancelled";
    mocks.retrieve.mockResolvedValue(session({ status: "complete", payment_status: "paid", payment_intent: "pi_example" }));
    mocks.refund.mockResolvedValue({ id: "re_example", status: "pending" });
    expect((await reconcilePayment(id)).paymentStatus).toBe("refund_pending");
    mocks.retrieveRefund.mockResolvedValue({ id: "re_example", status: "succeeded" });
    expect((await reconcilePayment(id)).paymentStatus).toBe("refunded");
  });
  it("allows a fresh attempt after a session expires", async () => {
    await confirmCheckout(asRide(), "card");
    const previousAttempt = saved.paymentAttempt;
    mocks.retrieve.mockResolvedValueOnce(session({ status: "expired" }));
    await confirmCheckout(asRide(), "card");
    expect(saved.paymentAttempt).not.toBe(previousAttempt);
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });
  it("rejects inactive trips and missing or invalid fares", async () => {
    saved.status = "pending";
    await expect(confirmCheckout(asRide(), "cash")).rejects.toThrow("after a partner accepts");
    saved.status = "accepted"; saved.estimatedFare = NaN;
    await expect(confirmCheckout(asRide(), "cash")).rejects.toThrow("not available");
    expect(() => amountInCents(Infinity)).toThrow();
    expect(() => amountInCents(-1)).toThrow();
    expect(() => amountInCents(0.1)).toThrow();
    expect(amountInCents(10.12)).toBe(1012);
  });
  it("disables online checkout without configuration or a trusted HTTPS origin", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(onlinePaymentAvailable()).toBe(false);
    await expect(confirmCheckout(asRide(), "card")).rejects.toThrow("unavailable");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_example");
    vi.stubEnv("CHECKOUT_APP_URL", "http://example.com");
    expect(onlinePaymentAvailable()).toBe(false);
  });
});

describe("signed webhook", () => {
  it("rejects invalid signatures before accessing rides", async () => {
    mocks.event.mockImplementation(() => { throw new Error("invalid signature"); });
    expect((await webhook(new Request("http://localhost", { method: "POST", body: "{}" }))).status).toBe(400);
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("reconciles signed events from the provider instead of trusting their status alone", async () => {
    await confirmCheckout(asRide(), "card");
    mocks.event.mockReturnValue({ type: "checkout.session.completed", data: { object: session({ payment_status: "paid" }) } });
    const response = await webhook(new Request("http://localhost", { method: "POST", body: "signed payload", headers: { "stripe-signature": "signature" } }));
    expect(response.status).toBe(200);
    expect(mocks.event).toHaveBeenCalledWith("signed payload", "signature", "whsec_example");
    expect(saved.paymentStatus).toBe("pending");
  });
});
