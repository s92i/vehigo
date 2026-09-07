import { Bike, Car, CarFront, Package, Truck } from "lucide-react";
import type { VehicleType } from "@/features/partner/onboarding/validation";

export default function VehicleIcon({ type, size = 24 }: { type: VehicleType | ""; size?: number }) {
  const Icon = { bike: Bike, car: Car, auto: CarFront, loading: Package, truck: Truck }[type || "car"];
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}
