// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/rides/[id]/route";
import { PATCH as location } from "@/app/api/rides/[id]/location/route";
import { presentRide } from "@/features/rides/server";
import { pickupPin } from "@/features/rides/pickup-pin";
import type { IRide } from "@/models/ride.model";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), find: vi.fn(), change: vi.fn(), update: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findOne: mocks.user } }));
vi.mock("@/models/vehicle.model", () => ({ default: {} }));
vi.mock("@/models/ride.model", () => ({ default: { init: async () => undefined, findOne: mocks.find, findOneAndUpdate: mocks.change, updateOne: mocks.update } }));
vi.mock("@/features/rides/payments", () => ({ reconcilePayment: vi.fn() }));

const id = "a".repeat(24);
const context = { params: Promise.resolve({ id }) };
const request = (body: unknown = {}) => new Request("http://localhost/test", { method: "PATCH", body: JSON.stringify(body) });
const ride = { _id: id, rider: "rider", partner: "partner", status: "accepted", journeyStage: "arrived", pickup: { coordinates: [6.6, 36.3] }, drop: { coordinates: [6.7, 36.4] }, expiresAt: new Date(), driverLocation: { position: [36.3, 6.6], accuracy: 10, updatedAt: new Date() }, pickupPinAttempts: 2 } as unknown as IRide;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "test-only-journey-secret");
  mocks.auth.mockResolvedValue({ user: { email: "test@example.test" } });
  mocks.user.mockResolvedValue({ _id: "partner", role: "partner" });
  mocks.find.mockReturnValue({ lean: async () => ride });
  mocks.change.mockReturnValue({ lean: async () => ride });
  mocks.update.mockResolvedValue({ matchedCount: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("pickup PIN and journey access", () => {
  it("rejects non-string actions before attempting a trip change", async () => {
    expect((await PATCH(request({ action: ["complete"] }), context)).status).toBe(400);
    expect(mocks.change).not.toHaveBeenCalled();
  });
  it("reveals the PIN and location only on the owning rider’s active detail read", async () => {
    mocks.user.mockResolvedValue({ _id: "rider", role: "user" });
    const response = await GET(request(), context);
    const data = (await response.json()).ride;
    expect(mocks.find).toHaveBeenCalledWith({ _id: id, rider: "rider" });
    expect(data.pickupPin).toMatch(/^\d{6}$/);
    expect(data.driverLocation.position).toEqual([36.3, 6.6]);
    expect(data).not.toHaveProperty("pickupPinAttempts");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    for (const view of [presentRide(ride), presentRide(ride, true), presentRide({ ...ride, status: "completed" }, false, true)]) {
      expect(view).not.toHaveProperty("pickupPin");
      expect(view).not.toHaveProperty("driverLocation");
    }
    expect(presentRide({ ...ride, journeyStage: "in_progress" }, false, true)).not.toHaveProperty("pickupPin");
    expect(pickupPin(id.toUpperCase())).toBe(data.pickupPin);
  });
  it("denies partner access to the rider’s PIN and denies rider stage changes", async () => {
    expect((await GET(request(), context)).status).toBe(403);
    mocks.user.mockResolvedValue({ _id: "rider", role: "user" });
    expect((await PATCH(request({ action: "start", pin: pickupPin(id) }), context)).status).toBe(403);
    expect(mocks.change).not.toHaveBeenCalled();
  });
  it("rejects incorrect and malformed PINs without advancing the journey", async () => {
    expect((await PATCH(request({ action: "start", pin: "123" }), context)).status).toBe(400);
    expect(mocks.change).not.toHaveBeenCalled();
    const wrong = pickupPin(id) === "000000" ? "111111" : "000000";
    expect((await PATCH(request({ action: "start", pin: wrong }), context)).status).toBe(400);
    expect(mocks.change).toHaveBeenCalledTimes(1);
    expect(mocks.change.mock.calls[0][0]).toMatchObject({ partner: "partner", status: "accepted", journeyStage: "arrived" });
    expect(mocks.change.mock.calls[0][1].$inc).toEqual({ pickupPinAttempts: 1 });
  });
  it("refuses exhausted attempts even with the correct PIN", async () => {
    mocks.change.mockReturnValue({ lean: async () => null });
    expect((await PATCH(request({ action: "start", pin: pickupPin(id) }), context)).status).toBe(409);
    expect(mocks.change).toHaveBeenCalledTimes(1);
  });
  it("starts only an arrived trip belonging to the assigned partner", async () => {
    expect((await PATCH(request({ action: "start", pin: pickupPin(id) }), context)).status).toBe(200);
    expect(mocks.change.mock.calls[1][0]).toEqual({ _id: id, partner: "partner", status: "accepted", journeyStage: "arrived" });
    expect(mocks.change.mock.calls[1][1].$set).toEqual({ journeyStage: "in_progress", startedAt: expect.any(Date) });
  });
  it.each(["cancel", "release"])("blocks %s after pickup", async action => {
    mocks.user.mockResolvedValue({ _id: action === "cancel" ? "rider" : "partner", role: action === "cancel" ? "user" : "partner" });
    mocks.change.mockReturnValue({ lean: async () => null });
    expect((await PATCH(request({ action }), context)).status).toBe(409);
    expect(mocks.change.mock.calls[0][0].journeyStage).toEqual({ $ne: "in_progress" });
  });
});

describe("trip-scoped GPS updates", () => {
  const fix = () => ({ position: [36.3, 6.6], accuracy: 12, capturedAt: Date.now() });
  it("requires authentication and the partner role", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await location(request(fix()), context)).status).toBe(401);
    mocks.user.mockResolvedValue({ _id: "rider", role: "user" });
    expect((await location(request(fix()), context)).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each([{ position: [91, 0] }, { position: [0, 181] }, { accuracy: -1 }, { accuracy: "10" }, { capturedAt: 0 }, { capturedAt: Date.now() + 60000 }])("rejects invalid or old GPS samples %j", async invalid => {
    expect((await location(request({ ...fix(), ...invalid }), context)).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("scopes writes to the assigned active ride and prevents older positions replacing newer ones", async () => {
    const sample = fix();
    expect((await location(request(sample), context)).status).toBe(200);
    expect(mocks.update.mock.calls[0][0]).toEqual({ _id: id, partner: "partner", status: "accepted", $or: [{ "driverLocation.updatedAt": { $lt: new Date(sample.capturedAt) } }, { driverLocation: { $exists: false } }] });
    mocks.update.mockResolvedValue({ matchedCount: 0 });
    expect((await location(request(fix()), context)).status).toBe(409);
  });
  it.each([-3600000, 3600000])("accepts a fresh GPS sample when the browser clock differs by %i ms", async offset => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      expect((await location(request({ position: [36.3, 6.6], accuracy: 25000, capturedAt: now + offset - 2000, sentAt: now + offset }), context)).status).toBe(200);
      expect(mocks.update.mock.calls[0][1].$set.driverLocation).toEqual({ position: [36.3, 6.6], accuracy: 25000, updatedAt: new Date(now - 2000) });
    } finally { vi.restoreAllMocks(); }
  });
  it("does not treat an old sample as fresh just because the device clock is different", async () => {
    const now = Date.now() + 3600000;
    const response = await location(request({ ...fix(), capturedAt: now - 60000, sentAt: now }), context);
    expect(response.status).toBe(400);
    expect((await response.json()).message).toContain("outdated");
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
