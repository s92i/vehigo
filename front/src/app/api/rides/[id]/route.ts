import { isValidObjectId } from "mongoose";
import { approvedVehicleFilter, availablePartnerFilter, distanceKm } from "@/features/rides/policy";
import { currentUser, failure, json, presentRide, readBody, RideError } from "@/features/rides/server";
import { NEARBY_RADIUS_KM } from "@/features/user/nearby-vehicles";
import Ride from "@/models/ride.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Invalid trip.");
    const { action } = await readBody(request);
    if (!["accept", "complete", "cancel", "release"].includes(String(action))) throw new RideError("Choose a valid trip action.");
    const user = await currentUser(action === "cancel" ? "user" : "partner");
    await Ride.init();
    if (action === "accept") {
      const [ride, vehicle, available] = await Promise.all([
        Ride.findOne({ _id: id, status: "pending", expiresAt: { $gt: new Date() } }).lean(),
        Vehicle.findOne({ owner: user._id, ...approvedVehicleFilter }).lean(),
        User.findOne({ _id: user._id, ...availablePartnerFilter() }).lean(),
      ]);
      if (!ride || !vehicle || !available?.location || vehicle.type !== ride.vehicleType || String(ride.rider) === String(user._id)
        || distanceKm([available.location.coordinates[1], available.location.coordinates[0]], [ride.pickup.coordinates[1], ride.pickup.coordinates[0]]) > NEARBY_RADIUS_KM) {
        throw new RideError("This trip is no longer available in your area. Refresh your requests.", 409);
      }
      const updated = await Ride.findOneAndUpdate({ _id: id, status: "pending", expiresAt: { $gt: new Date() } }, { $set: {
        status: "accepted", acceptedAt: new Date(), partner: user._id, partnerName: user.name, vehicleModel: vehicle.model, vehicleNumber: vehicle.number,
        estimatedFare: Math.round((vehicle.baseFare + vehicle.pricePerKm * ride.distanceKm) * 100) / 100, waitingCharge: vehicle.waitingCharge,
      } }, { returnDocument: "after", runValidators: true }).lean();
      if (!updated) throw new RideError("Another partner accepted this trip, or the rider cancelled it.", 409);
      return json({ ride: presentRide(updated, true) });
    }
    const filter = action === "cancel"
      ? { _id: id, rider: user._id, status: { $in: ["pending" as const, "accepted" as const] } }
      : { _id: id, partner: user._id, status: "accepted" as const };
    const updated = await Ride.findOneAndUpdate(filter, { $set: {
      status: action === "complete" ? "completed" : "cancelled",
      ...(action === "complete" ? { completedAt: new Date() } : { cancelledAt: new Date() }),
    } }, { returnDocument: "after" }).lean();
    if (!updated) throw new RideError("This trip has already changed. Refresh to see its status.", 409);
    return json({ ride: presentRide(updated, action !== "cancel") });
  } catch (error) { return failure(error); }
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser("user");
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
    const ride = await Ride.findOne({ _id: id, rider: user._id }).lean();
    if (!ride) throw new RideError("Trip not found.", 404);
    return json({ ride: presentRide(ride) });
  } catch (error) { return failure(error); }
}
