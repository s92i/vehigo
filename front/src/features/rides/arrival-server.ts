import Ride, { type IRide } from "@/models/ride.model";
import { TRACKING_STALE_MS } from "./journey";
import { ARRIVAL_MAX_AGE_MS, ARRIVAL_REFRESH_MS, type ArrivalReason, type ArrivalResponse, type StoredArrival } from "./arrival";
import { distanceKm, validPosition } from "./policy";
import type { DrivingRoute } from "@/features/user/trip";

export function arrivalBlocked(ride: IRide, now = Date.now()): ArrivalReason | null {
  if (ride.status !== "accepted") return "inactive";
  if (ride.journeyStage === "arrived") return "arrived";
  if (ride.journeyStage !== "on_way") return "not_on_way";
  const gps = ride.driverLocation;
  if (!gps || !validPosition(gps.position)) return "no_location";
  const age = now - new Date(gps.updatedAt).getTime();
  if (!Number.isFinite(age) || age > TRACKING_STALE_MS || age < -5000) return "stale";
  if (!Number.isFinite(gps.accuracy) || gps.accuracy < 0 || gps.accuracy > 150) return "approximate";
  return null;
}

// Accept zero-length routes at pickup, but never fabricate a road route or ETA.
export function parseArrivalRoute(data: unknown): DrivingRoute {
  const payload = data as { code?: string; routes?: { distance?: number; duration?: number; geometry?: { type?: string; coordinates?: number[][] } }[] };
  const route = payload?.routes?.[0];
  const points = route?.geometry?.coordinates;
  if (payload?.code !== "Ok" || !route || !Number.isFinite(route.distance) || route.distance! < 0
    || !Number.isFinite(route.duration) || route.duration! < 0 || !Array.isArray(points) || points.length < 2 || points.length > 20000
    || !points.every(point => Array.isArray(point) && point.length === 2 && validPosition([point[1], point[0]]))) throw new Error("Invalid pickup route");
  return { coordinates: points.map(([lon, lat]) => [lat, lon]), distanceKm: route.distance! / 1000, durationMinutes: route.duration! / 60 };
}

function ready(ride: IRide, now = Date.now()): ArrivalResponse | null {
  const estimate = ride.pickupArrival;
  if (!estimate || !ride.driverLocation || arrivalBlocked(ride, now)) return null;
  const validForMs = Math.min(ARRIVAL_MAX_AGE_MS - (now - new Date(estimate.calculatedAt).getTime()),
    TRACKING_STALE_MS - (now - new Date(estimate.sourceUpdatedAt).getTime()));
  if (!Number.isFinite(validForMs) || validForMs <= 0 || distanceKm(estimate.sourcePosition, ride.driverLocation.position) > 0.25) return null;
  return { status: "ready", route: { coordinates: estimate.coordinates, distanceKm: estimate.distanceKm, durationMinutes: estimate.durationMinutes }, validForMs };
}

export async function pickupArrival(ride: IRide): Promise<ArrivalResponse> {
  const blocked = arrivalBlocked(ride);
  if (blocked) return { status: "unavailable", reason: blocked };
  const cached = ready(ride);
  if (cached && ride.pickupArrival && Date.now() - new Date(ride.pickupArrival.calculatedAt).getTime() < ARRIVAL_REFRESH_MS) return cached;
  const requestedAt = new Date();
  // Shared across tabs and app instances; also backs off on provider failures.
  const claimed = await Ride.findOneAndUpdate({ _id: ride._id, rider: ride.rider, partner: ride.partner, status: "accepted", journeyStage: "on_way",
    $or: [{ pickupArrivalRequestedAt: { $lte: new Date(requestedAt.getTime() - ARRIVAL_REFRESH_MS) } }, { pickupArrivalRequestedAt: { $exists: false } }],
  }, { $set: { pickupArrivalRequestedAt: requestedAt } }, { returnDocument: "after" }).lean();
  if (!claimed) return cached ?? { status: "unavailable", reason: "updating" };
  const blockedAfterClaim = arrivalBlocked(claimed);
  if (blockedAfterClaim) return { status: "unavailable", reason: blockedAfterClaim };
  const gps = claimed.driverLocation!;
  const [lat, lon] = gps.position;
  const [pickupLon, pickupLat] = claimed.pickup.coordinates;
  let route: DrivingRoute;
  try {
    const base = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
    const response = await fetch(`${base.replace(/\/$/, "")}/route/v1/driving/${lon},${lat};${pickupLon},${pickupLat}?overview=simplified&geometries=geojson&steps=false&alternatives=false&radiuses=150;150`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Routing unavailable");
    route = parseArrivalRoute(await response.json());
  } catch {
    // Never log the routing URL: it contains precise trip coordinates.
    return { status: "unavailable", reason: "unavailable" };
  }
  const estimate: StoredArrival = { ...route, sourcePosition: gps.position, sourceUpdatedAt: gps.updatedAt, calculatedAt: new Date() };
  const updated = await Ride.findOneAndUpdate({ _id: claimed._id, rider: claimed.rider, partner: claimed.partner,
    status: "accepted", journeyStage: "on_way", pickupArrivalRequestedAt: requestedAt,
  }, { $set: { pickupArrival: estimate } }, { returnDocument: "after", runValidators: true }).lean();
  // Arrival/cancellation/completion during routing must not resurrect tracking.
  if (!updated) return { status: "unavailable", reason: "inactive" };
  const finalBlocked = arrivalBlocked(updated);
  return finalBlocked ? { status: "unavailable", reason: finalBlocked } : ready(updated) ?? { status: "unavailable", reason: "updating" };
}
