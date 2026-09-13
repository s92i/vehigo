import Ride from "@/models/ride.model";
import { chatParticipant, requireActiveChat } from "@/features/rides/chat-server";
import { generateSuggestions } from "@/features/rides/chat-suggestions";
import { failure, json, RideError } from "@/features/rides/server";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { ride, role, filter } = await chatParticipant((await context.params).id);
    requireActiveChat(ride);
    const now = new Date();
    const field = role === "partner" ? "chatPartnerSuggestedAt" : "chatUserSuggestedAt";
    // Atomic, persisted throttling applies across tabs and server instances.
    const allowed = await Ride.updateOne({ ...filter, status: "accepted", $or: [
      { [field]: { $exists: false } }, { [field]: { $lte: new Date(now.getTime() - 10000) } },
    ] }, { $set: { [field]: now } });
    if (!allowed.modifiedCount) return Response.json({ message: "New suggestions will be available in a moment." }, {
      status: 429, headers: { "Retry-After": "10", "Cache-Control": "private, no-store" },
    });
    const suggestions = await generateSuggestions(ride, role);
    if (!await Ride.exists({ ...filter, status: "accepted" })) throw new RideError("This trip has ended. Chat is now closed.", 409);
    return json(suggestions);
  } catch (error) { return failure(error); }
}
