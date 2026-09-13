import { journeyLabels, type JourneyStage } from "@/features/rides/journey";
export type RideStatus = "pending" | "accepted" | "completed" | "cancelled" | "expired";
export type AdminRide = {
  id: string; status: RideStatus; vehicleType: string; pickup: string; drop: string;
  riderName: string; riderEmail?: string; partnerName?: string; partnerEmail?: string;
  vehicleModel?: string; vehicleNumber?: string; distanceKm: number; estimatedFare?: number;
  paymentMethod?: "cash" | "card"; paymentStatus?: string; paymentAmount?: number;
  createdAt: string; acceptedAt?: string; completedAt?: string; cancelledAt?: string; expiresAt: string;
  checkoutConfirmedAt?: string; paidAt?: string; waitingCharge?: number;
  journeyStage?: JourneyStage; onWayAt?: string; arrivedAt?: string; startedAt?: string;
};
export type ActivityItem = { id: string; kind: "rides" | "payments" | "reviews" | "accounts"; title: string; at: string; subject: string; actor?: string; reason?: string; rideId?: string; href?: string };
export type ActivityPage = { items: ActivityItem[]; page: number; pages: number; total: number };
export type RidePage = { rides: AdminRide[]; page: number; pages: number; total: number };
export type OperationsOverview = {
  generatedAt: string; total: number; completed: number; cancelled: number; expired: number;
  active: number; waiting: number; inProgress: number; collectedOnline: number;
  availablePartners: number; totalPartners: number; totalRiders: number;
  pendingPayments: number; pendingRefunds: number; pendingReviews: number;
  statuses: { status: RideStatus; count: number }[];
  trend: { day: string; requested: number; completed: number }[];
  recentRides: AdminRide[]; activity: ActivityItem[];
};
export const statusLabels: Record<RideStatus, string> = { pending: "Waiting for partner", accepted: "Assigned trips", completed: "Completed", cancelled: "Cancelled", expired: "Expired" };
export const adminRideLabel = (ride: AdminRide) => ride.status === "accepted" ? journeyLabels[ride.journeyStage ?? "accepted"] : statusLabels[ride.status];
export function paymentLabel(ride: Pick<AdminRide, "paymentMethod" | "paymentStatus">) {
  if (ride.paymentStatus === "paid") return "Paid online";
  if (ride.paymentStatus === "refunded") return "Refunded";
  if (ride.paymentStatus === "refund_pending") return "Refund pending";
  if (ride.paymentMethod === "cash") return "Cash selected";
  if (ride.paymentMethod === "card") return ride.paymentStatus === "pending" ? "Payment pending" : "Unpaid online";
  return "Not selected";
}
