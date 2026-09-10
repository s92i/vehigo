// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import User from "../../server/models/user.model.js";
import FrontUser from "@/models/user.model";
import { createUserPresenceStore } from "../../server/user-presence.js";

describe("user persistence", () => {
  it("updates existing users and guards offline writes against stale socket IDs", async () => {
    const userModel = { updateOne: vi.fn().mockResolvedValue({ matchedCount: 1 }), updateMany: vi.fn() };
    const presence = createUserPresenceStore(userModel as never);
    await presence.setOnline("user-1", "socket-1");
    expect(userModel.updateOne).toHaveBeenLastCalledWith({ _id: "user-1" }, { $set: { isOnline: true, socketId: "socket-1" } }, { runValidators: true });
    await presence.updateLocation("user-1", [78.532, 25.431]);
    expect(userModel.updateOne).toHaveBeenLastCalledWith({ _id: "user-1", role: { $ne: "partner" } }, { $set: { location: { type: "Point", coordinates: [78.532, 25.431] } } }, { runValidators: true });
    await presence.setOffline("user-1", "socket-1");
    expect(userModel.updateOne).toHaveBeenLastCalledWith({ _id: "user-1", socketId: "socket-1" }, { $set: { isOnline: false, socketId: null } });
    userModel.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(presence.setOnline("deleted-user", "socket-1")).rejects.toThrow("User no longer exists");
  });

  it("resets stale presence on startup without changing locations or profile timestamps", async () => {
    const userModel = { updateMany: vi.fn() };
    await createUserPresenceStore(userModel as never).initialize();
    expect(userModel.updateMany).toHaveBeenCalledWith({}, { $set: { isOnline: false, socketId: null } }, { timestamps: false });
  });

  for (const [name, Model] of [["server", User], ["frontend", FrontUser]] as const) {
    it(`${name} model allows no location and validates GeoJSON points`, async () => {
      const user = new Model({ name: "Test User", email: "test@example.com" });
      expect(user.isOnline).toBe(false);
      expect(user.socketId).toBeNull();
      expect(user.location).toBeUndefined();
      await expect(user.validate()).resolves.toBeUndefined();
      for (const coordinates of [[0, 0], [-180, -90], [180, 90]]) {
        user.set("location", { type: "Point", coordinates });
        await expect(user.validate()).resolves.toBeUndefined();
      }
      for (const coordinates of [[], [0], [0, 0, 0], [181, 0], [0, -91], [NaN, 0]]) {
        user.set("location", { type: "Point", coordinates });
        await expect(user.validate()).rejects.toThrow();
      }
    });
  }
});
