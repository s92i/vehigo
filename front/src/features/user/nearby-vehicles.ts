import { isBaseFareValid, isPricePerKmValid, isVehicleType, isWaitingChargeValid, type VehicleType } from "@/features/partner/onboarding/validation";

export const NEARBY_RADIUS_KM = 10;
export const NEARBY_VEHICLE_LIMIT = 50;

export type NearbyVehicle = {
  id: string;
  type: VehicleType;
  model: string;
  number?: string;
  imageUrl?: string;
  baseFare: number;
  pricePerKm: number;
  waitingCharge: number;
  currency: "USD";
  pickupDistanceKm: number;
};

export function isNearbyVehicle(value: unknown): value is NearbyVehicle {
  if (!value || typeof value !== "object") return false;
  const vehicle = value as Partial<NearbyVehicle>;
  return typeof vehicle.id === "string" && vehicle.id.length > 0
    && typeof vehicle.model === "string" && vehicle.model.trim().length > 0
    && (vehicle.number === undefined || typeof vehicle.number === "string")
    && (vehicle.imageUrl === undefined || typeof vehicle.imageUrl === "string")
    && typeof vehicle.type === "string" && isVehicleType(vehicle.type)
    && isBaseFareValid(vehicle.baseFare) && isPricePerKmValid(vehicle.pricePerKm)
    && isWaitingChargeValid(vehicle.waitingCharge) && vehicle.currency === "USD"
    && typeof vehicle.pickupDistanceKm === "number" && Number.isFinite(vehicle.pickupDistanceKm)
    && vehicle.pickupDistanceKm >= 0 && vehicle.pickupDistanceKm <= NEARBY_RADIUS_KM;
}
