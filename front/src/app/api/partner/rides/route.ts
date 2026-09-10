import { availablePartnerFilter, partnerReadinessIssue } from "@/features/rides/policy";
import { currentUser, failure, json, presentRide } from "@/features/rides/server";
import { NEARBY_RADIUS_KM } from "@/features/user/nearby-vehicles";
import Ride, { type IRide } from "@/models/ride.model";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";

export async function GET() {
  try {
    const user = await currentUser("partner");
    await Ride.init();
    const [vehicle, eligible, active] = await Promise.all([
      Vehicle.findOne({ owner: user._id }).lean(),
      User.exists({ _id: user._id, ...availablePartnerFilter() }),
      Ride.findOne({ partner: user._id, status: "accepted" }).lean(),
    ]);
    const readinessIssue = partnerReadinessIssue(user, vehicle);
    const online = !!eligible && !readinessIssue && !!vehicle && !!user.location;
    const rides = online && !active ? await Ride.aggregate<IRide & { pickupDistanceKm: number }>([
      { $geoNear: {
        key: "pickup", near: user.location!, spherical: true, distanceField: "pickupDistanceKm", distanceMultiplier: 0.001,
        maxDistance: NEARBY_RADIUS_KM * 1000,
        query: { status: "pending", expiresAt: { $gt: new Date() }, vehicleType: vehicle!.type, rider: { $ne: user._id } },
      } },
      { $limit: 50 },
    ]).option({ maxTimeMS: 5000 }).exec() : [];
    return json({
      availability: {
        online, enabled: user.acceptingTrips ?? false, mode: user.locationMode ?? "live",
        label: user.locationLabel ?? "", position: user.location ? [user.location.coordinates[1], user.location.coordinates[0]] : null,
        updatedAt: user.locationUpdatedAt ?? null, vehicleType: vehicle?.type ?? null,
        reason: readinessIssue ?? (!user.acceptingTrips ? "You’re offline. Choose your location and go online to receive requests."
          : !online ? "Location or availability has expired. Update your location to receive requests."
          : active ? "You’re on a trip. New requests resume when it ends."
          : `Receiving ${vehicle!.type} requests within ${NEARBY_RADIUS_KM} km of your location.`),
      },
      rides: rides.map(ride => ({ ...presentRide(ride), pickupDistanceKm: ride.pickupDistanceKm,
        estimatedFare: Math.round((vehicle!.baseFare + vehicle!.pricePerKm * ride.distanceKm) * 100) / 100, waitingCharge: vehicle!.waitingCharge })),
      active: active ? presentRide(active, true) : null,
    });
  } catch (error) { return failure(error); }
}
