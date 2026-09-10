import { isContactValid } from "@/features/user/booking";
import { isVehicleType } from "@/features/partner/onboarding/validation";
import { REQUEST_LIFETIME_MS, validPosition } from "@/features/rides/policy";
import { currentUser, failure, json, presentRide, readBody, RideError } from "@/features/rides/server";
import { parseDrivingRoute } from "@/features/user/trip";
import Ride from "@/models/ride.model";

export async function GET() {
  try {
    const user = await currentUser("user");
    const rides = await Ride.find({ rider: user._id }).sort({ createdAt: -1 }).limit(10).lean();
    return json({ rides: rides.map(ride => presentRide(ride)) });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const user = await currentUser("user");
    const body = await readBody(request);
    const { vehicle, mobile, requestKey } = body;
    const pickup = body.pickup as { text?: unknown; position?: unknown } | undefined;
    const drop = body.drop as { text?: unknown; position?: unknown } | undefined;
    if (typeof vehicle !== "string" || !isVehicleType(vehicle)
      || typeof mobile !== "string" || !isContactValid(mobile)
      || typeof requestKey !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(requestKey)
      || typeof pickup?.text !== "string" || !pickup.text.trim() || pickup.text.length > 300 || !validPosition(pickup.position)
      || typeof drop?.text !== "string" || !drop.text.trim() || drop.text.length > 300 || !validPosition(drop.position)
      || pickup.position.every((n, i) => n === (drop.position as number[])[i])) {
      throw new RideError("Provide a vehicle type, contact number and two confirmed locations.");
    }
    await Ride.init();
    const previous = await Ride.findOne({ rider: user._id, requestKey }).lean();
    if (previous) return json({ ride: presentRide(previous) });
    await Ride.updateMany({ rider: user._id, status: "pending", expiresAt: { $lte: new Date() } }, { $set: { status: "expired" } });
    const active = await Ride.findOne({ rider: user._id, status: { $in: ["pending", "accepted"] } }).lean();
    if (active) return json({ ride: presentRide(active) });

    // Recompute distance on the server: browser estimates cannot set a partner's fare.
    const [pLat, pLon] = pickup.position;
    const [dLat, dLon] = drop.position;
    let distanceKm: number;
    try {
      const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${pLon},${pLat};${dLon},${dLat}?overview=full&geometries=geojson&steps=false`, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("Route unavailable");
      distanceKm = parseDrivingRoute(await response.json()).distanceKm;
    } catch { throw new RideError("We couldn’t verify the route. Please try again.", 503); }

    const ride = await Ride.create({
      rider: user._id, requestKey, vehicleType: vehicle, contact: mobile,
      pickup: { type: "Point", coordinates: [pLon, pLat] }, pickupLabel: pickup.text.trim(),
      drop: { type: "Point", coordinates: [dLon, dLat] }, dropLabel: drop.text.trim(),
      distanceKm, status: "pending", expiresAt: new Date(Date.now() + REQUEST_LIFETIME_MS),
    });
    return json({ ride: presentRide(ride) }, 201);
  } catch (error) { return failure(error); }
}
