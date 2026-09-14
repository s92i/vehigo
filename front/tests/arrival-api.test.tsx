// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/rides/[id]/arrival/route";
import { parseArrivalRoute } from "@/features/rides/arrival-server";
import type { IRide } from "@/models/ride.model";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), find: vi.fn(), change: vi.fn(), fetch: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/models/user.model", () => ({ default: { findOne: mocks.user } }));
vi.mock("@/models/ride.model", () => ({ default: { findOne: mocks.find, findOneAndUpdate: mocks.change } }));
const id = "a".repeat(24);
const context = { params: Promise.resolve({ id }) };
const request = () => new Request(`http://localhost/api/rides/${id}/arrival?latitude=0&longitude=0`);
const payload = { code: "Ok", routes: [{ distance: 1800, duration: 240, geometry: { coordinates: [[6.61, 36.31], [6.6, 36.3]] } }] };
let ride: IRide;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OSRM_BASE_URL", "https://router.project-osrm.org");
  vi.stubGlobal("fetch", mocks.fetch);
  ride = { _id: id, rider: "rider", partner: "partner", status: "accepted", journeyStage: "on_way", pickup: { coordinates: [6.6, 36.3] }, driverLocation: { position: [36.31, 6.61], accuracy: 12, updatedAt: new Date() } } as unknown as IRide;
  mocks.auth.mockResolvedValue({ user: { email: "rider@example.test" } });
  mocks.user.mockResolvedValue({ _id: "rider", role: "user" });
  mocks.find.mockReturnValue({ lean: async () => ride });
  mocks.change.mockImplementation((_filter, update) => ({ lean: async () => { ride = { ...ride, ...update.$set }; return ride; } }));
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => payload });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("arrival estimate access and routing", () => {
  it("uses only the owning rider’s stored driver and pickup coordinates", async () => {
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(mocks.find).toHaveBeenCalledWith({ _id: id, rider: "rider" });
    expect(mocks.fetch.mock.calls[0][0]).toContain("/driving/6.61,36.31;6.6,36.3?");
    const data = await response.json();
    expect(data.status).toBe("ready");
    expect(data.route).toEqual({ durationMinutes: 4, distanceKm: 1.8, coordinates: [[36.31, 6.61], [36.3, 6.6]] });
    expect(data.validForMs).toBeGreaterThan(0);
    expect(data).not.toHaveProperty("pickupPin");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("denies anonymous users, partners and unrelated riders before contacting the provider", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await GET(request(), context)).status).toBe(401);
    mocks.user.mockResolvedValueOnce({ _id: "partner", role: "partner" });
    expect((await GET(request(), context)).status).toBe(403);
    mocks.find.mockReturnValue({ lean: async () => null });
    expect((await GET(request(), context)).status).toBe(404);
    expect((await GET(request(), { params: Promise.resolve({ id: "bad" }) })).status).toBe(404);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each(["pending", "completed", "cancelled", "expired"] as const)("does not route %s trips", async status => {
    ride.status = status;
    expect(await (await GET(request(), context)).json()).toEqual({ status: "unavailable", reason: "inactive" });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each(["accepted", "arrived", "in_progress"] as const)("does not route the %s stage", async stage => {
    ride.journeyStage = stage;
    expect((await (await GET(request(), context)).json()).status).toBe("unavailable");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each(["missing", "stale", "approximate"])("withholds estimates when GPS is %s", async type => {
    if (type === "missing") ride.driverLocation = undefined;
    if (type === "stale") ride.driverLocation!.updatedAt = new Date(Date.now() - 46000);
    if (type === "approximate") ride.driverLocation!.accuracy = 900;
    expect((await (await GET(request(), context)).json()).reason).toBe(type === "missing" ? "no_location" : type);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("reuses a recent saved estimate without making another routing request", async () => {
    await GET(request(), context);
    expect((await (await GET(request(), context)).json()).status).toBe("ready");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
  it("does not serve a saved estimate after the driver’s location stops updating", async () => {
    await GET(request(), context);
    ride.driverLocation!.updatedAt = new Date(Date.now() - 46000);
    expect((await (await GET(request(), context)).json()).reason).toBe("stale");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
  it("honors the shared refresh lease when another tab is already calculating", async () => {
    mocks.change.mockReturnValue({ lean: async () => null });
    expect((await (await GET(request(), context)).json()).reason).toBe("updating");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("does not return or save an estimate after the trip ends during routing", async () => {
    mocks.change.mockImplementationOnce((_filter, update) => ({ lean: async () => ({ ...ride, ...update.$set }) })).mockReturnValueOnce({ lean: async () => null });
    expect((await (await GET(request(), context)).json()).reason).toBe("inactive");
    expect(mocks.change.mock.calls[1][0]).toMatchObject({ rider: "rider", partner: "partner", status: "accepted", journeyStage: "on_way" });
  });
  it.each(["network", "invalid", "no-route"])("keeps a %s routing failure separate from GPS tracking", async failure => {
    if (failure === "network") mocks.fetch.mockRejectedValue(new Error("timeout"));
    else mocks.fetch.mockResolvedValue({ ok: true, json: async () => failure === "invalid" ? { code: "Ok", routes: [{ distance: -1 }] } : { code: "NoRoute" } });
    expect(await (await GET(request(), context)).json()).toEqual({ status: "unavailable", reason: "unavailable" });
    expect(ride.driverLocation).toBeTruthy();
    expect(ride.pickupArrival).toBeUndefined();
  });
  it("accepts a zero-length road route without falsely marking the driver arrived", async () => {
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ code: "Ok", routes: [{ distance: 0, duration: 0, geometry: { coordinates: [[6.6, 36.3], [6.6, 36.3]] } }] }) });
    expect((await (await GET(request(), context)).json()).route.durationMinutes).toBe(0);
    expect(ride.journeyStage).toBe("on_way");
  });
  it("rejects invalid road geometry", () => {
    expect(() => parseArrivalRoute({ code: "Ok", routes: [{ distance: 100, duration: 20, geometry: { coordinates: [[6.6, 91], [6.6, 36.3]] } }] })).toThrow();
  });
});
