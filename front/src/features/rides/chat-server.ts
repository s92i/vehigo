import { isValidObjectId } from "mongoose";
import Ride, { type IRide } from "@/models/ride.model";
import { currentUser, RideError } from "./server";
import type { ChatRole } from "./chat";

export async function chatParticipant(id: string) {
  const user = await currentUser();
  if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
  const role: ChatRole = user.role === "partner" ? "partner" : "user";
  const filter = { _id: id, [role === "partner" ? "partner" : "rider"]: user._id };
  const ride = await Ride.findOne(filter).lean();
  if (!ride || !ride.partner || ride.status === "pending" || ride.status === "expired") throw new RideError("Ride chat not found.", 404);
  return { ride, role, filter };
}

export function requireActiveChat(ride: IRide) {
  if (ride.status !== "accepted") throw new RideError("This trip has ended. Chat is now closed.", 409);
}

export function presentChat(ride: IRide, role: ChatRole) {
  return {
    role, active: ride.status === "accepted",
    messages: (ride.chatMessages ?? []).map(message => ({ ...message, createdAt: message.createdAt.toISOString() })),
  };
}
