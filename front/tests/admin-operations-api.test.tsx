// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as rides } from "@/app/api/admin/rides/route";
import { GET as activity } from "@/app/api/admin/activity/route";
import { GET as overview } from "@/app/api/admin/operations/route";
import { GET as detail } from "@/app/api/admin/rides/[id]/route";
import { readFilters, ridesPipeline, activityPipeline } from "@/features/admin/operations/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), admin: vi.fn(), aggregate: vi.fn(), db: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: mocks.db }));
vi.mock("@/models/user.model", () => ({ default: { collection: { name: "users" }, findOne: mocks.admin } }));
vi.mock("@/models/vehicle.model", () => ({ default: { collection: { name: "vehicles" } } }));
vi.mock("@/models/ride.model", () => ({ default: { aggregate: mocks.aggregate } }));
const request = (query = "") => new Request(`http://localhost/api/admin/rides?${query}`);
beforeEach(() => {
  vi.resetAllMocks(); mocks.auth.mockResolvedValue({ user: { email: "ADMIN@example.com", role: "admin" } });
  mocks.admin.mockReturnValue({ select: () => ({ lean: async () => ({ _id: "admin" }) }) });
  mocks.aggregate.mockReturnValue({ option: async () => [{ rows: [], items: [], count: [] }] });
});
describe("admin access", () => {
  it.each([rides, activity, overview])("rejects unauthenticated and non-admin sessions before database reads", async route => {
    mocks.auth.mockResolvedValueOnce(null); expect((await route(request())).status).toBe(401);
    mocks.auth.mockResolvedValueOnce({ user: { email: "user@example.com", role: "user" } }); expect((await route(request())).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled(); expect(mocks.aggregate).not.toHaveBeenCalled();
  });
  it("checks the current database role so a stale admin session cannot read rides", async () => {
    mocks.admin.mockReturnValue({ select: () => ({ lean: async () => null }) });
    expect((await rides(request())).status).toBe(403);
    expect(mocks.admin).toHaveBeenCalledWith({ email: "admin@example.com", role: "admin" });
    expect(mocks.aggregate).not.toHaveBeenCalled();
  });
  it("returns bounded pages and disables caching", async () => {
    mocks.aggregate.mockReturnValue({ option: async () => [{ rows: [{ id: "sample" }], count: [{ total: 42 }] }] });
    const response = await rides(request("page=2"));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ rides: [{ id: "sample" }], total: 42, page: 2, pages: 3 });
  });
  it("returns not found for invalid or absent ride IDs", async () => {
    expect((await detail(request(), { params: Promise.resolve({ id: "invalid" }) })).status).toBe(404);
    mocks.aggregate.mockReturnValue({ option: async () => [] });
    expect((await detail(request(), { params: Promise.resolve({ id: "a".repeat(24) }) })).status).toBe(404);
  });
});
describe("global query constraints", () => {
  it.each(["range=2", "page=-1", "page=10001", "page=1.5", "status=oops", "payment=oops", "vehicle=oops", "kind=oops", `q=${"a".repeat(101)}`])("rejects invalid filters: %s", query => {
    expect(() => readFilters(new URLSearchParams(query))).toThrow();
  });
  it("uses inclusive UTC days, keeps active rides globally visible, and treats searches literally", () => {
    const filters = readFilters(new URLSearchParams("range=7&status=active&q=A.*&page=2"), new Date("2026-09-13T15:10:00Z"));
    expect(filters.start?.toISOString()).toBe("2026-09-07T00:00:00.000Z");
    const serialized = JSON.stringify(ridesPipeline(filters));
    expect(serialized).toContain('"$lte"'); expect(serialized).toContain('"expired"');
    expect(serialized).toContain('"$skip":20'); expect(serialized).toContain('"$limit":20');
    expect(serialized).toContain(JSON.stringify("A\\.\\*"));
    for (const secret of ["password", "stripeSessionId", "requestKey", "contact"]) expect(serialized).not.toContain(secret);
  });
  it("filters activity by event date, limits results, and never infers event dates from updatedAt", () => {
    const serialized = JSON.stringify(activityPipeline(readFilters(new URLSearchParams("kind=reviews"))));
    expect(serialized).toContain('"events.kind":"reviews"');
    expect(serialized).toContain('"$type":"date"'); expect(serialized).toContain('"$limit":20');
    expect(serialized).not.toContain("updatedAt");
  });
});
