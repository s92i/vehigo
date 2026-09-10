import type { LocationValue } from "@/features/user/booking";

export type RideView = {
  id: string;
  vehicleType: string;
  pickup: LocationValue;
  drop: LocationValue;
  status: "pending" | "accepted" | "completed" | "cancelled" | "expired";
  expiresAt: string;
  createdAt?: string;
  acceptedAt?: string;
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
};
export type TripHistoryPage = { rides: RideView[]; nextCursor: string | null };
export type PartnerFeed = {
  availability: { online: boolean; enabled: boolean; mode: "live" | "manual"; label: string; position: [number, number] | null; updatedAt: string | null; vehicleType: string | null; reason: string };
  rides: RideView[];
  active: RideView | null;
};
