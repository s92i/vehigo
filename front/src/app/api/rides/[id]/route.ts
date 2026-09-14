import { isValidObjectId } from "mongoose";
import { approvedVehicleFilter, availablePartnerFilter, distanceKm } from "@/features/rides/policy";
import { currentUser, failure, json, presentRide, readBody, RideError } from "@/features/rides/server";
import { NEARBY_RADIUS_KM } from "@/features/user/nearby-vehicles";
import Ride from "@/models/ride.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import { reconcilePayment } from "@/features/rides/payments";
import { matchesPickupPin, pickupPin } from "@/features/rides/pickup-pin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Invalid trip.");
    const { action, pin } = await readBody(request);
    if (typeof action !== "string" || !["accept", "on_way", "arrive", "start", "complete", "cancel", "release"].includes(action)) throw new RideError("Choose a valid trip action.");
    const user = await currentUser(action === "cancel" ? "user" : "partner");
    await Ride.init();
    if (action === "accept") {
      pickupPin(id); // Fail before accepting if PIN generation is unavailable.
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
        status: "accepted", journeyStage: "accepted", pickupPinAttempts: 0, acceptedAt: new Date(), partner: user._id, partnerName: user.name, vehicleModel: vehicle.model, vehicleNumber: vehicle.number,
        estimatedFare: Math.round((vehicle.baseFare + vehicle.pricePerKm * ride.distanceKm) * 100) / 100, waitingCharge: vehicle.waitingCharge,
        baseFare: vehicle.baseFare, pricePerKm: vehicle.pricePerKm,
      } }, { returnDocument: "after", runValidators: true }).lean();
      if (!updated) throw new RideError("Another partner accepted this trip, or the rider cancelled it.", 409);
      return json({ ride: presentRide(updated, true) });
    }
    const assigned = { _id: id, partner: user._id, status: "accepted" as const };
    if (action === "on_way" || action === "arrive" || action === "start") {
      if (action === "start") {
        if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw new RideError("Enter the rider’s six-digit pickup PIN.");
        // Five attempts per rolling five-minute window, shared across tabs/instances.
        await Ride.updateOne({ ...assigned, journeyStage: "arrived", pickupPinAttemptedAt: { $lte: new Date(Date.now() - 300000) } }, { $set: { pickupPinAttempts: 0 } });
        const attempt = await Ride.findOneAndUpdate({ ...assigned, journeyStage: "arrived",
          $or: [{ pickupPinAttempts: { $lt: 5 } }, { pickupPinAttempts: { $exists: false } }],
        }, { $inc: { pickupPinAttempts: 1 }, $set: { pickupPinAttemptedAt: new Date() } }, { returnDocument: "after" }).lean();
        if (!attempt) throw new RideError("Unable to start. Mark arrival first; after five PIN attempts, wait five minutes and try again.", 409);
        if (!matchesPickupPin(id, pin)) throw new RideError("Incorrect pickup PIN. Ask the rider to check their trip screen.", 400);
      }
      const updated = await Ride.findOneAndUpdate({ ...assigned,
        ...(action === "on_way" ? { $or: [{ journeyStage: "accepted" }, { journeyStage: { $exists: false } }] }
          : { journeyStage: action === "arrive" ? "on_way" : "arrived" }),
      }, { $set: action === "on_way" ? { journeyStage: "on_way", onWayAt: new Date() }
        : action === "arrive" ? { journeyStage: "arrived", arrivedAt: new Date() }
        : { journeyStage: "in_progress", startedAt: new Date() },
        ...(action === "arrive" || action === "start" ? { $unset: { pickupArrival: 1, pickupArrivalRequestedAt: 1 } } : {}),
      }, { returnDocument: "after", runValidators: true }).lean();
      if (!updated) throw new RideError("This trip has already changed. Refresh to see its status.", 409);
      return json({ ride: presentRide(updated, true) });
    }
    const filter = action === "cancel"
      ? { _id: id, rider: user._id, status: { $in: ["pending" as const, "accepted" as const] }, journeyStage: { $ne: "in_progress" as const } }
      : { ...assigned, journeyStage: action === "complete" ? "in_progress" as const : { $ne: "in_progress" as const } };
    const updated = await Ride.findOneAndUpdate(filter, { $set: {
      status: action === "complete" ? "completed" : "cancelled",
      ...(action === "complete" ? { completedAt: new Date() } : { cancelledAt: new Date() }),
    }, $unset: { driverLocation: 1, pickupPinAttempts: 1, pickupPinAttemptedAt: 1, pickupArrival: 1, pickupArrivalRequestedAt: 1 } }, { returnDocument: "after" }).lean();
    if (!updated) throw new RideError("This trip has already changed. Refresh to see its status.", 409);
    if (updated.status === "cancelled" && updated.paymentAttempt) {
      try { return json({ ride: presentRide(await reconcilePayment(id), action !== "cancel") }); }
      catch (error) {
        // Cancellation remains effective if the payment provider is temporarily down.
        // The persisted pending state is retried on reads and signed webhook delivery.
        console.error("[payments] Cancellation reconciliation pending", error);
        await Ride.updateOne({ _id: id, paymentStatus: { $ne: "refunded" } }, { $set: { paymentStatus: "refund_pending" } });
        return json({ ride: presentRide({ ...updated, paymentStatus: "refund_pending" }, action !== "cancel") });
      }
    }
    return json({ ride: presentRide(updated, action !== "cancel") });
  } catch (error) { return failure(error); }
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser("user");
    const { id } = await context.params;
    if (!isValidObjectId(id)) throw new RideError("Trip not found.", 404);
    let ride = await Ride.findOne({ _id: id, rider: user._id }).lean();
    if (!ride) throw new RideError("Trip not found.", 404);
    if (ride.paymentAttempt && (ride.paymentStatus === "pending" || ride.paymentStatus === "refund_pending" || (ride.status === "cancelled" && ride.paymentStatus === "paid"))) ride = await reconcilePayment(id);
    return json({ ride: presentRide(ride, false, true) });
  } catch (error) { return failure(error); }
}
