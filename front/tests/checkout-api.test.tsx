// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/rides/[id]/checkout/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), find: vi.fn(), confirm: vi.fn(), reconcile: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findOne: mocks.user } }));
vi.mock("@/models/ride.model", () => ({ default: { findOne: mocks.find } }));
vi.mock("@/features/rides/payments", () => ({ confirmCheckout: mocks.confirm, reconcilePayment: mocks.reconcile, onlinePaymentAvailable: () => false }));
const id = "a".repeat(24);
const ride = { _id: id, rider: "rider", status: "accepted", vehicleType: "car", pickup: { coordinates: [6.6, 36.3] }, pickupLabel: "City", drop: { coordinates: [6.7, 36.4] }, dropLabel: "Airport", distanceKm: 12.5, estimatedFare: 45, expiresAt: new Date(), paymentAttempt: undefined };
const context = { params: Promise.resolve({ id }) };
const request = (body?: unknown) => new Request("http://localhost/api/rides/checkout", body ? { method: "POST", body: JSON.stringify(body) } : undefined);
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "test-only-checkout-secret");
  mocks.auth.mockResolvedValue({ user: { email: "rider@example.com" } });
  mocks.user.mockResolvedValue({ _id: "rider", role: "user" });
  mocks.find.mockReturnValue({ lean: async () => ride });
  mocks.confirm.mockResolvedValue({ ride });
});
afterEach(() => vi.unstubAllEnvs());
describe("checkout ownership and validation", () => {
  it("loads only the authenticated rider’s trip and exposes no provider secrets", async () => {
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(mocks.find).toHaveBeenCalledWith({ _id: id, rider: "rider" });
    const data = await response.json();
    expect(data.onlineAvailable).toBe(false);
    expect(data.ride).not.toHaveProperty("paymentAttempt");
    expect(data.ride).not.toHaveProperty("stripeSessionId");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it("ignores client amounts and currency", async () => {
    expect((await POST(request({ method: "cash", amount: 1, currency: "inr" }), context)).status).toBe(200);
    expect(mocks.confirm).toHaveBeenCalledWith(ride, "cash");
  });
  it("rejects invalid payment methods", async () => {
    expect((await POST(request({ method: "free" }), context)).status).toBe(400);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("rejects unauthenticated users, partners, missing trips and invalid IDs", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await POST(request({ method: "cash" }), context)).status).toBe(401);
    mocks.user.mockResolvedValueOnce({ role: "partner" });
    expect((await POST(request({ method: "cash" }), context)).status).toBe(403);
    mocks.find.mockReturnValue({ lean: async () => null });
    expect((await POST(request({ method: "cash" }), context)).status).toBe(404);
    expect((await GET(request(), { params: Promise.resolve({ id: "bad" }) })).status).toBe(404);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});
