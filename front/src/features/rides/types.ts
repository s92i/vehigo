import type { LocationValue } from "@/features/user/booking";
import type { DriverLocation, JourneyStage } from "./journey";

export type RideView = {
  id: string;
  vehicleType: string;
  pickup: LocationValue;
  drop: LocationValue;
  status: "pending" | "accepted" | "completed" | "cancelled" | "expired";
  expiresAt: string;
  createdAt?: string;
  acceptedAt?: string;
  journeyStage?: JourneyStage;
  onWayAt?: string;
  arrivedAt?: string;
  startedAt?: string;
  pickupPin?: string;
  driverLocation?: DriverLocation;
  completedAt?: string;
  cancelledAt?: string;
  distanceKm: number;
  pickupDistanceKm?: number;
  estimatedFare?: number;
  waitingCharge?: number;
  partnerName?: string;
  vehicleModel?: string;
  vehicleNumber?: string;
  contact?: string;
  baseFare?: number;
  pricePerKm?: number;
  paymentMethod?: "cash" | "card";
  paymentStatus?: "unpaid" | "pending" | "paid" | "refund_pending" | "refunded";
  checkoutConfirmedAt?: string;
  paymentAmount?: number;
  paidAt?: string;
};
export type TripHistoryPage = { rides: RideView[]; nextCursor: string | null };
export function needsCheckout(ride?: RideView | null) {
  return !!ride && (ride.status === "accepted" || (ride.status === "completed"
    && !ride.checkoutConfirmedAt && (ride.baseFare !== undefined || ride.paymentMethod !== undefined)));
}
export type PartnerFeed = {
  availability: { online: boolean; enabled: boolean; mode: "live" | "manual"; label: string; position: [number, number] | null; updatedAt: string | null; vehicleType: string | null; reason: string };
  rides: RideView[];
  active: RideView | null;
};
