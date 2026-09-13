export type JourneyStage = "accepted" | "on_way" | "arrived" | "in_progress";

export const journeyLabels: Record<JourneyStage, string> = {
  accepted: "Partner assigned",
  on_way: "On the way to pickup",
  arrived: "Arrived at pickup",
  in_progress: "Trip in progress",
};

export const TRACKING_STALE_MS = 45_000;
export type DriverLocation = { position: [number, number]; accuracy: number; updatedAt: string; ageMs?: number };
