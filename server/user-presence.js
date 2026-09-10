import User from "./models/user.model.js";

export function createUserPresenceStore(userModel = User) {
  return {
    async setOnline(userId, socketId) {
      const result = await userModel.updateOne(
        { _id: userId },
        { $set: { isOnline: true, socketId } },
        { runValidators: true },
      );
      if (!result.matchedCount) throw new Error("User no longer exists.");
    },
    async setOffline(userId, socketId) {
      // A late disconnect must never clear a newer connection's presence.
      await userModel.updateOne(
        { _id: userId, socketId },
        { $set: { isOnline: false, socketId: null } },
      );
    },
    async updateLocation(userId, coordinates) {
      const result = await userModel.updateOne(
        // Partner location is owned by the authenticated availability API.
        // Older tabs must not overwrite an explicitly selected area.
        { _id: userId, role: { $ne: "partner" } },
        { $set: { location: { type: "Point", coordinates } } },
        { runValidators: true },
      );
      if (!result.matchedCount) throw new Error("Use partner location settings, or sign in again.");
    },
    async initialize() {
      // A single socket-server process owns presence. Previous sockets cannot
      // survive a restart; also backfill defaults on pre-existing accounts.
      await userModel.updateMany({}, { $set: { isOnline: false, socketId: null } },
        { timestamps: false });
    },
  };
}
