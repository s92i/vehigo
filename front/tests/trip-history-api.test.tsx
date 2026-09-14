// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as partnerHistory } from "@/app/api/partner/rides/history/route";
import { GET as riderHistory } from "@/app/api/rides/history/route";
import { GET as getTrip, PATCH } from "@/app/api/rides/[id]/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), find: vi.fn(), findOne: vi.fn(), update: vi.fn(), lean: vi.fn(), sort: vi.fn(), limit: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findOne: mocks.user } }));
vi.mock("@/models/vehicle.model", () => ({ default: {} }));
vi.mock("@/models/ride.model", () => ({ default: { init: async () => undefined, find: mocks.find, findOne: mocks.findOne, findOneAndUpdate: mocks.update } }));

const id = "a".repeat(24);
const ride = { _id: id, rider: "rider-id", partner: "partner-id", vehicleType: "car", pickup: { coordinates: [6.6, 36.3] }, pickupLabel: "City", drop: { coordinates: [6.7, 36.4] }, dropLabel: "Airport", status: "completed", contact: "private-number", requestKey: "private-key", distanceKm: 12.5, estimatedFare: 45, createdAt: new Date("2026-09-10T10:00:00Z"), updatedAt: new Date("2026-09-10T11:00:00Z"), completedAt: new Date("2026-09-10T11:00:00Z"), expiresAt: new Date("2026-09-10T10:10:00Z") };
const request = (query = "") => new Request(`http://localhost/api/partner/rides/history${query}`);
const context = { params: Promise.resolve({ id }) };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { email: "test@example.com" } });
  mocks.user.mockResolvedValue({ _id: "partner-id", role: "partner" });
  mocks.find.mockReturnValue({ sort: mocks.sort });
  mocks.sort.mockReturnValue({ limit: mocks.limit });
  mocks.limit.mockReturnValue({ lean: mocks.lean });
  mocks.lean.mockResolvedValue([ride]);
  mocks.findOne.mockReturnValue({ lean: async () => ride });
  mocks.update.mockReturnValue({ lean: async () => ride });
});

describe("history access and pagination", () => {
  it("lists only this partner’s finished trips and omits private contact and request data", async () => {
    const response = await partnerHistory(request());
    expect(response.status).toBe(200);
    expect(mocks.find).toHaveBeenCalledWith({ partner: "partner-id", status: { $in: ["completed", "cancelled"] } });
    const data = await response.json();
    expect(data.rides[0].completedAt).toBe("2026-09-10T11:00:00.000Z");
    expect(data.rides[0]).not.toHaveProperty("contact");
    expect(data.rides[0]).not.toHaveProperty("requestKey");
    expect(data.rides[0]).not.toHaveProperty("rider");
    expect(data.nextCursor).toBeNull();
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it("paginates more than 20 trips and applies the status and cursor", async () => {
    mocks.lean.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...ride, _id: index.toString(16).padStart(24, "0") })));
    const data = await (await partnerHistory(request(`?status=completed&cursor=${id}`))).json();
    expect(data.rides).toHaveLength(20);
    expect(data.nextCursor).toBe((19).toString(16).padStart(24, "0"));
    const query = mocks.find.mock.calls[0][0];
    expect(query.partner).toBe("partner-id"); expect(query.status).toBe("completed");
    expect(String(query._id.$lt)).toBe(id);
    expect(mocks.sort).toHaveBeenCalledWith({ _id: -1 });
    expect(mocks.limit).toHaveBeenCalledWith(21);
  });
  it("limits rider history to the current rider", async () => {
    mocks.user.mockResolvedValue({ _id: "rider-id", role: "user" });
    expect((await riderHistory(request())).status).toBe(200);
    expect(mocks.find).toHaveBeenCalledWith({ rider: "rider-id", status: { $in: ["completed", "cancelled", "expired", "pending"] }, $or: [{ status: { $ne: "pending" } }, { expiresAt: { $lte: expect.any(Date) } }] });
  });
  it("rejects missing sessions and wrong roles before querying history", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await partnerHistory(request())).status).toBe(401);
    mocks.user.mockResolvedValue({ _id: "rider-id", role: "user" });
    expect((await partnerHistory(request())).status).toBe(403);
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it.each(["?status=accepted", "?cursor=invalid"])("rejects invalid history filters %s", async query => {
    expect((await partnerHistory(request(query))).status).toBe(400);
    expect(mocks.find).not.toHaveBeenCalled();
  });
});

describe("saved trip completion", () => {
  it("loads a saved trip by id only for its rider", async () => {
    mocks.user.mockResolvedValue({ _id: "rider-id", role: "user" });
    expect((await getTrip(request(), context)).status).toBe(200);
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: id, rider: "rider-id" });
    mocks.findOne.mockReturnValue({ lean: async () => null });
    expect((await getTrip(request(), context)).status).toBe(404);
  });
  it("records completion time atomically with the assigned partner and accepted status", async () => {
    const response = await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "complete" }) }), context);
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ _id: id, partner: "partner-id", status: "accepted", journeyStage: "in_progress" }, { $set: { status: "completed", completedAt: expect.any(Date) }, $unset: { driverLocation: 1, pickupPinAttempts: 1, pickupPinAttemptedAt: 1, pickupArrival: 1, pickupArrivalRequestedAt: 1 } }, { returnDocument: "after" });
    expect((await response.json()).ride.completedAt).toBe("2026-09-10T11:00:00.000Z");
  });
  it("cannot complete an unassigned or already ended trip", async () => {
    mocks.update.mockReturnValue({ lean: async () => null });
    expect((await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "complete" }) }), context)).status).toBe(409);
  });
  it("does not allow riders to mark trips complete", async () => {
    mocks.user.mockResolvedValue({ _id: "rider-id", role: "user" });
    expect((await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "complete" }) }), context)).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("uses the saved update timestamp for older completed trips", async () => {
    mocks.lean.mockResolvedValue([{ ...ride, completedAt: undefined }]);
    expect((await (await partnerHistory(request())).json()).rides[0].completedAt).toBe(ride.updatedAt.toISOString());
  });
});
