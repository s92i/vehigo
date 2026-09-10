import { isValidObjectId, Types } from "mongoose";
import Ride from "@/models/ride.model";
import { currentUser, failure, json, presentRide, RideError } from "./server";

export async function tripHistory(request: Request, role: "partner" | "user") {
  try {
    const user = await currentUser(role);
    const query = new URL(request.url).searchParams;
    const status = query.get("status") || "all";
    const cursor = query.get("cursor");
    if (status !== "all" && status !== "completed" && status !== "cancelled") throw new RideError("Choose a valid trip status.");
    if (cursor && !isValidObjectId(cursor)) throw new RideError("Invalid history page.");
    const rides = await Ride.find({
      [role === "partner" ? "partner" : "rider"]: user._id,
      status: status === "all" ? { $in: role === "partner" ? ["completed", "cancelled"] : ["completed", "cancelled", "expired", "pending"] } : status,
      ...(role === "user" && status === "all" ? { $or: [{ status: { $ne: "pending" as const } }, { expiresAt: { $lte: new Date() } }] } : {}),
      ...(cursor ? { _id: { $lt: new Types.ObjectId(cursor) } } : {}),
    }).sort({ _id: -1 }).limit(21).lean();
    const page = rides.slice(0, 20);
    return json({ rides: page.map(ride => presentRide(ride)), nextCursor: rides.length > 20 ? String(page[19]._id) : null });
  } catch (error) { return failure(error); }
}
