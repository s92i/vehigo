// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/user/vehicles/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), connect: vi.fn(), owners: vi.fn(), vehicles: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/models/user.model", () => ({ default: { find: mocks.owners } }));
vi.mock("@/models/vehicle.model", () => ({ default: { find: mocks.vehicles } }));

beforeEach(() => {
  mocks.auth.mockResolvedValue({ user: { email: "test@example.com" } });
  mocks.connect.mockResolvedValue(undefined);
  mocks.owners.mockReturnValue({ select: () => ({ lean: async () => [{ _id: "owner" }] }) });
  mocks.vehicles.mockReturnValue({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
});

describe("vehicle listing access", () => {
  it("requires authentication before querying the database", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost/api/user/vehicles?type=car"))).status).toBe(401);
    expect(mocks.connect).not.toHaveBeenCalled();
  });
  it("rejects unknown categories", async () => {
    expect((await GET(new Request("http://localhost/api/user/vehicles?type=unknown"))).status).toBe(400);
    expect(mocks.connect).not.toHaveBeenCalled();
  });
  it("only queries active, approved and priced vehicles from approved partners", async () => {
    const response = await GET(new Request("http://localhost/api/user/vehicles?type=car"));
    expect(response.status).toBe(200);
    expect(mocks.owners).toHaveBeenCalledWith({ role: "partner", partnerStatus: "approved", videoKycStatus: "approved" });
    expect(mocks.vehicles).toHaveBeenCalledWith(expect.objectContaining({ type: "car", status: "approved", isActive: true, owner: { $in: ["owner"] }, pricingCurrency: "USD", baseFare: { $gte: 20, $lte: 5000 } }));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ vehicles: [] });
  });
  it("reports a database failure without returning fabricated results", async () => {
    mocks.connect.mockRejectedValue(new Error("Database offline"));
    const response = await GET(new Request("http://localhost/api/user/vehicles?type=car"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "We couldn’t load vehicles. Please try again." });
  });
});
