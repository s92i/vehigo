import { PRICING_LIMITS, isBaseFareValid, isPricePerKmValid, isWaitingChargeValid } from "@/features/partner/onboarding/validation";

export const AVAILABILITY_LEASE_MS = 60_000;
export const LOCATION_MAX_AGE_MS = 120_000;
export const REQUEST_LIFETIME_MS = 10 * 60_000;

export function availablePartnerFilter(now = new Date()) {
  return {
    role: "partner" as const, partnerStatus: "approved" as const, videoKycStatus: "approved" as const,
    acceptingTrips: true, availableUntil: { $gt: now },
    $or: [{ locationMode: "manual" as const }, { locationMode: "live" as const, locationUpdatedAt: { $gt: new Date(now.getTime() - LOCATION_MAX_AGE_MS) } }],
  };
}

export const approvedVehicleFilter = {
  status: "approved", isActive: true, pricingCurrency: "USD",
  baseFare: { $gte: PRICING_LIMITS.baseFare.min, $lte: PRICING_LIMITS.baseFare.max },
  pricePerKm: { $gte: PRICING_LIMITS.pricePerKm.min, $lte: PRICING_LIMITS.pricePerKm.max },
  waitingCharge: { $gte: PRICING_LIMITS.waitingCharge.min, $lte: PRICING_LIMITS.waitingCharge.max },
};

type ReadinessPartner = { partnerStatus: string; videoKycStatus: string };
type ReadinessVehicle = { status?: string; isActive?: boolean; pricingCurrency?: string; baseFare?: number; pricePerKm?: number; waitingCharge?: number };

export function partnerReadinessIssue(partner: ReadinessPartner, vehicle: ReadinessVehicle | null): string | null {
  if (partner.partnerStatus !== "approved") return "Your partner application must be approved before going online.";
  if (partner.videoKycStatus !== "approved") return "Your video identity verification must be approved before going online.";
  if (!vehicle) return "Add a vehicle and complete its review before going online.";
  if (vehicle.status !== "approved") return "Your vehicle or updated fares are awaiting approval. Check your vehicle review status.";
  if (!vehicle.isActive) return "Your vehicle listing is inactive. Activate your listing before going online.";
  if (!isBaseFareValid(vehicle.baseFare) || !isPricePerKmValid(vehicle.pricePerKm) || !isWaitingChargeValid(vehicle.waitingCharge)) {
    return "Your saved fares are incomplete or outside the supported limits. Update your pricing before going online.";
  }
  if (vehicle.pricingCurrency !== "USD") return vehicle.pricingCurrency === "INR"
    ? "Your fares have a legacy currency marker. Select Go online to update it automatically."
    : "Your saved fare currency is unsupported. Open pricing and save your fares in USD.";
  return null;
}

export function validPosition(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(n => typeof n === "number" && Number.isFinite(n))
    && Math.abs(value[0]) <= 90 && Math.abs(value[1]) <= 180;
}

export function distanceKm(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2
    + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
