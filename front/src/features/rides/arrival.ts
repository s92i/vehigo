import type { DrivingRoute } from "@/features/user/trip";

export const ARRIVAL_REFRESH_MS = 20_000;
export const ARRIVAL_MAX_AGE_MS = 35_000;
export type StoredArrival = DrivingRoute & { sourcePosition: [number, number]; sourceUpdatedAt: Date; calculatedAt: Date };
export type ArrivalReason = "inactive" | "not_on_way" | "arrived" | "no_location" | "stale" | "approximate" | "updating" | "unavailable";
export type ArrivalResponse = { status: "ready"; route: DrivingRoute; validForMs: number }
  | { status: "unavailable"; reason: ArrivalReason };
