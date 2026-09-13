import Ride from "@/models/ride.model";
import { CHAT_HISTORY_LIMIT, MAX_CHAT_LENGTH } from "@/features/rides/chat";
import { chatParticipant, presentChat, requireActiveChat } from "@/features/rides/chat-server";
import { failure, json, readBody, RideError } from "@/features/rides/server";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { ride, role } = await chatParticipant((await context.params).id);
    return json(presentChat(ride, role));
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const { ride, role, filter } = await chatParticipant((await context.params).id);
    requireActiveChat(ride);
    if (Number(request.headers.get("content-length")) > 10000) throw new RideError("Message is too long.", 413);
    const body = await readBody(request);
    if (typeof body.text !== "string" || !body.text.trim() || body.text.trim().length > MAX_CHAT_LENGTH) throw new RideError(`Write a message of 1–${MAX_CHAT_LENGTH} characters.`);
    if (typeof body.id !== "string" || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(body.id)) throw new RideError("Invalid message identifier.");
    const text = body.text.trim();
    // Retrying a send after a lost response must not send the same message twice.
    const existing = ride.chatMessages?.find(message => message.id === body.id);
    if (existing) {
      if (existing.role !== role || existing.text !== text) throw new RideError("Message identifier already used.", 409);
      return json(presentChat(ride, role));
    }
    const now = new Date();
    const sentAt = role === "partner" ? "chatPartnerSentAt" : "chatUserSentAt";
    const updated = await Ride.findOneAndUpdate({
      ...filter, status: "accepted", "chatMessages.id": { $ne: body.id },
      $or: [{ [sentAt]: { $exists: false } }, { [sentAt]: { $lte: new Date(now.getTime() - 1000) } }],
    }, {
      $push: { chatMessages: { $each: [{ id: body.id, role, text, createdAt: now }], $slice: -CHAT_HISTORY_LIMIT } },
      $set: { [sentAt]: now },
    }, { returnDocument: "after", runValidators: true }).lean();
    if (!updated) {
      const latest = await Ride.findOne(filter).lean();
      if (!latest) throw new RideError("Ride chat not found.", 404);
      requireActiveChat(latest);
      if (latest.chatMessages?.some(message => message.id === body.id && message.role === role && message.text === text)) return json(presentChat(latest, role));
      return Response.json({ message: "Please wait a moment before sending another message." }, { status: 429, headers: { "Retry-After": "1", "Cache-Control": "private, no-store" } });
    }
    return json(presentChat(updated, role), 201);
  } catch (error) { return failure(error); }
}
