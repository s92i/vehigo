// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/partner/vehicle/image/route";
import { GET } from "@/app/api/vehicles/[id]/image/route";

const mocks = vi.hoisted(() => ({ user: vi.fn(), find: vi.fn(), update: vi.fn(), upload: vi.fn(), remove: vi.fn(), auth: vi.fn(), connect: vi.fn(), findById: vi.fn(), getImage: vi.fn() }));
vi.mock("@/features/partner/onboarding/server/current-user", () => ({
  requireOnboardingUser: mocks.user,
  onboardingErrorResponse: (error: { status?: number }, message: string) => Response.json({ message }, { status: error.status || 500 }),
}));
vi.mock("@/lib/tigris", () => ({ uploadVehicleImage: mocks.upload, deleteVehicleImage: mocks.remove, getVehicleImage: mocks.getImage, isVehicleImageKey: (key: unknown) => typeof key === "string" && key.startsWith("vehicle-images/") }));
vi.mock("@/models/vehicle.model", () => ({ default: { findOne: mocks.find, updateOne: mocks.update, findById: mocks.findById } }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
const vehicleId = "a".repeat(24);
const newKey = "vehicle-images/owner/new.jpg";
const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], "car.jpg", { type: "image/jpeg" });
function request(file: File = jpeg) {
  const body = new FormData(); body.set("image", file);
  return new Request("http://localhost/api/partner/vehicle/image", { method: "POST", body });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ _id: "owner", role: "partner" });
  mocks.find.mockResolvedValue({ _id: vehicleId, imageObjectKey: "vehicle-images/owner/old.jpg" });
  mocks.upload.mockResolvedValue(newKey);
  mocks.update.mockResolvedValue({ matchedCount: 1 });
  mocks.auth.mockResolvedValue({ user: { email: "rider@example.com" } });
  mocks.findById.mockReturnValue({ select: () => ({ lean: async () => ({ imageObjectKey: newKey }) }) });
  mocks.getImage.mockResolvedValue({ ContentType: "image/jpeg", Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } });
});

describe("partner vehicle photos", () => {
  it("restricts uploads to partners and updates only their own vehicle photo", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.user).toHaveBeenCalledWith({ allowedRoles: ["partner"], minimumCompletedStep: 1 });
    expect(mocks.find).toHaveBeenCalledWith({ owner: "owner" });
    expect(mocks.update).toHaveBeenCalledWith({ _id: vehicleId, owner: "owner" }, { $set: { imageObjectKey: newKey, imageUrl: `/api/vehicles/${vehicleId}/image?v=new.jpg` } }, { runValidators: true });
    expect(mocks.remove).toHaveBeenCalledWith("vehicle-images/owner/old.jpg");
    expect(await response.json()).toEqual({ imageUrl: `/api/vehicles/${vehicleId}/image?v=new.jpg` });
  });
  it.each([401, 403])("rejects unauthorized access (%s) before reading or storing files", async status => {
    mocks.user.mockRejectedValue({ status });
    expect((await POST(request())).status).toBe(status);
    expect(mocks.find).not.toHaveBeenCalled(); expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("requires an existing owned vehicle", async () => {
    mocks.find.mockResolvedValue(null);
    expect((await POST(request())).status).toBe(409);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it.each([
    new File(["<svg></svg>"], "car.svg", { type: "image/svg+xml" }),
    new File(["not an image"], "car.jpg", { type: "image/jpeg" }),
    new File([], "empty.png", { type: "image/png" }),
    new File([new Uint8Array([0xff, 0xd8, 0xff])], "fake.png", { type: "image/png" }),
  ])("rejects unsupported, empty, or spoofed images", async file => {
    expect((await POST(request(file))).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it("rejects files over 5 MB", async () => {
    expect((await POST(request(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.jpg", { type: "image/jpeg" })))).status).toBe(413);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("preserves the old photo when storage fails", async () => {
    mocks.upload.mockRejectedValue(new Error("Storage unavailable"));
    expect((await POST(request())).status).toBe(500);
    expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("cleans up the new photo if saving fails", async () => {
    mocks.update.mockRejectedValue(new Error("Database unavailable"));
    expect((await POST(request())).status).toBe(500);
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(newKey);
  });
  it("serves a saved image to signed-in riders", async () => {
    const response = await GET(new Request("http://localhost"), { params: Promise.resolve({ id: vehicleId }) });
    expect(response.status).toBe(200); expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });
  it("requires a session to view photos", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost"), { params: Promise.resolve({ id: vehicleId }) })).status).toBe(401);
    expect(mocks.getImage).not.toHaveBeenCalled();
  });
});
