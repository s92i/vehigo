import { isValidObjectId } from "mongoose";
import { currentUser, failure, json, readBody, RideError } from "@/features/rides/server";
import { validPosition } from "@/features/rides/policy";
import Ride from "@/models/ride.model";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  // Capture arrival before authentication/database work can delay this sample.
  const receivedAt = Date.now();
  try {
    const user = await currentUser("partner");
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
    const { position, accuracy, capturedAt, sentAt } = await readBody(request);
    if (!validPosition(position)) throw new RideError("The browser returned invalid location coordinates. Retry GPS.");
    if (typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0) throw new RideError("The browser didn’t provide valid location accuracy. Retry GPS.");
    if (typeof capturedAt !== "number" || !Number.isFinite(capturedAt) || capturedAt <= 0
      || (sentAt !== undefined && (typeof sentAt !== "number" || !Number.isFinite(sentAt) || sentAt <= 0))) {
      throw new RideError("The browser didn’t provide a valid location timestamp. Retry GPS.");
    }
    // Compare times from the same clock. Browsers and the server may differ.
    // Older clients without sentAt retain their existing timestamp validation.
    const age = (typeof sentAt === "number" ? sentAt : receivedAt) - capturedAt;
    if (age > 30000 || age < -5000) throw new RideError("The browser returned an outdated location. Retry GPS to request a fresh position.");
    const updatedAt = new Date(receivedAt - Math.max(0, age));
    const updated = await Ride.updateOne({ _id: id, partner: user._id, status: "accepted",
      $or: [{ "driverLocation.updatedAt": { $lt: updatedAt } }, { driverLocation: { $exists: false } }],
    }, { $set: { driverLocation: { position, accuracy, updatedAt } } }, { runValidators: true });
    if (!updated.matchedCount) throw new RideError("Location wasn’t updated. The trip may have ended or a newer position was already received.", 409);
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
