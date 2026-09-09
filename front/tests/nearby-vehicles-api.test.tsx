// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/vehicles/nearby/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), connect: vi.fn(), aggregate: vi.fn(), exec: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/models/user.model", () => ({ default: { aggregate: mocks.aggregate } }));
vi.mock("@/models/vehicle.model", () => ({ default: { collection: { name: "vehicles" } } }));

const request = (body: unknown) => new Request("http://localhost/api/vehicles/nearby", { method: "POST", body: JSON.stringify(body) });
const validBody = { latitude: 36.3, longitude: 6.6, vehicleType: "car" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { email: "test@example.com" } });
  mocks.connect.mockResolvedValue(undefined);
  mocks.aggregate.mockReturnValue({ option: () => ({ exec: mocks.exec }) });
  mocks.exec.mockResolvedValue([]);
});

describe("nearby vehicle API", () => {
  it("requires authentication before searching", async () => {
    mocks.auth.mockResolvedValue(null);
    const response = await POST(request(validBody));
    expect(response.status).toBe(401);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.aggregate).not.toHaveBeenCalled();
  });
  it.each([
    null, [], "car", {}, { ...validBody, latitude: undefined }, { ...validBody, longitude: null },
    { ...validBody, latitude: "36.3" }, { ...validBody, longitude: true },
    { ...validBody, latitude: 91 }, { ...validBody, latitude: -91 },
    { ...validBody, longitude: 181 }, { ...validBody, longitude: -181 },
    { ...validBody, vehicleType: "spaceship" }, { ...validBody, vehicleType: { $ne: null } },
  ])("rejects invalid input without searching: %j", async body => {
    expect((await POST(request(body))).status).toBe(400);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.aggregate).not.toHaveBeenCalled();
  });
  it.each(["{", '{"latitude":1e999,"longitude":0,"vehicleType":"car"}'])("rejects malformed JSON or nonfinite coordinates", async body => {
    expect((await POST(new Request("http://localhost/api/vehicles/nearby", { method: "POST", body }))).status).toBe(400);
    expect(mocks.connect).not.toHaveBeenCalled();
  });
  it.each([[0, 0], [90, 180], [-90, -180]])("accepts valid coordinates (%s, %s) and treats no matches as success", async (latitude, longitude) => {
    const response = await POST(request({ ...validBody, latitude, longitude }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ vehicles: [] });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.aggregate).toHaveBeenCalledTimes(1);
  });
  it.each(["connect", "exec", "auth"] as const)("returns a retryable error without exposing %s failures", async operation => {
    mocks[operation].mockRejectedValue(new Error("secret database details"));
    const response = await POST(request(validBody));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "We couldn’t load nearby vehicles. Please try again." });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
