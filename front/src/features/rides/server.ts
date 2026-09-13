import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import type { IRide } from "@/models/ride.model";
import { pickupPin } from "./pickup-pin";

export class RideError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export async function currentUser(role?: "user" | "partner") {
  const session = await auth();
  if (!session?.user?.email) throw new RideError("Please sign in again.", 401);
  await connectDb();
  const user = await User.findOne({ email: session.user.email.trim().toLowerCase() });
  if (!user) throw new RideError("Account not found.", 401);
  if (role ? user.role !== role : !["user", "partner"].includes(user.role)) throw new RideError(`${role === "partner" ? "Partner" : "Rider"} account required.`, 403);
  return user;
}
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export function failure(error: unknown) {
  if (error instanceof RideError) return json({ message: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ message: "Provide valid JSON." }, 400);
  if (error && typeof error === "object" && "code" in error && error.code === 11000) return json({ message: "An active trip already exists. Refresh to see its status." }, 409);
  console.error("[rides] Request failed", error);
  return json({ message: "Unable to update trips. Please try again." }, 503);
}
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RideError("Provide a valid request.");
  return body;
}
export function presentRide(ride: IRide, includeContact = false, riderDetails = false) {
  return {
    id: String(ride._id), vehicleType: ride.vehicleType,
    pickup: { text: ride.pickupLabel, position: [ride.pickup.coordinates[1], ride.pickup.coordinates[0]] },
    drop: { text: ride.dropLabel, position: [ride.drop.coordinates[1], ride.drop.coordinates[0]] },
    status: ride.status === "pending" && ride.expiresAt <= new Date() ? "expired" : ride.status,
    expiresAt: ride.expiresAt, distanceKm: ride.distanceKm,
    createdAt: ride.createdAt, acceptedAt: ride.acceptedAt,
    journeyStage: ride.journeyStage ?? (ride.status === "accepted" ? "accepted" : undefined),
    onWayAt: ride.onWayAt, arrivedAt: ride.arrivedAt, startedAt: ride.startedAt,
    ...(riderDetails && ride.status === "accepted" ? {
      ...(ride.journeyStage !== "in_progress" ? { pickupPin: pickupPin(String(ride._id)) } : {}),
      driverLocation: ride.driverLocation ? {
        position: ride.driverLocation.position, accuracy: ride.driverLocation.accuracy, updatedAt: ride.driverLocation.updatedAt,
        ageMs: Math.max(0, Date.now() - new Date(ride.driverLocation.updatedAt).getTime()),
      } : undefined,
    } : {}),
    completedAt: ride.completedAt ?? (ride.status === "completed" ? ride.updatedAt : undefined),
    cancelledAt: ride.cancelledAt ?? (ride.status === "cancelled" ? ride.updatedAt : undefined),
    vehicleModel: ride.vehicleModel, vehicleNumber: ride.vehicleNumber, partnerName: ride.partnerName,
    estimatedFare: ride.estimatedFare, waitingCharge: ride.waitingCharge,
    baseFare: ride.baseFare, pricePerKm: ride.pricePerKm,
    paymentMethod: ride.paymentMethod, paymentStatus: ride.paymentStatus,
    checkoutConfirmedAt: ride.checkoutConfirmedAt, paymentAmount: ride.paymentAmount, paidAt: ride.paidAt,
    ...(includeContact ? { contact: ride.contact } : {}),
  };
}
