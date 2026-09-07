export type Coordinates = [number, number];

export type DrivingRoute = {
  coordinates: Coordinates[];
  distanceKm: number;
  durationMinutes: number;
};

export type RouteState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; route: DrivingRoute };

export function parseCoordinate(value: string | null, limit: number): number | null {
  if (!value?.trim()) return null;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && Math.abs(coordinate) <= limit ? coordinate : null;
}

export function readPosition(params: Pick<URLSearchParams, "get">, prefix: "pickup" | "drop"): Coordinates | null {
  const lat = parseCoordinate(params.get(`${prefix}lat`), 90);
  const lon = parseCoordinate(params.get(`${prefix}lon`), 180);
  return lat === null || lon === null ? null : [lat, lon];
}

export function formatDuration(minutes: number): string {
  const rounded = Math.max(1, Math.ceil(minutes));
  return rounded < 60 ? `${rounded} min` : `${Math.floor(rounded / 60)} hr${rounded % 60 ? ` ${rounded % 60} min` : ""}`;
}

// Only accept complete road geometry; never turn a failed route into a fare.
export function parseDrivingRoute(data: unknown): DrivingRoute {
  const result = data as { code?: string; routes?: { distance?: number; duration?: number; geometry?: { coordinates?: number[][] } }[] };
  const route = result?.routes?.[0];
  const coordinates = route?.geometry?.coordinates;
  if (result?.code !== "Ok" || !route || !Number.isFinite(route.distance) || route.distance! <= 0 ||
      !Number.isFinite(route.duration) || route.duration! <= 0 || !Array.isArray(coordinates) || coordinates.length < 2 ||
      !coordinates.every(point => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) {
    throw new Error("A driving route couldn’t be found. Check your locations or try again.");
  }
  return {
    coordinates: coordinates.map(([lon, lat]) => [lat, lon]),
    distanceKm: route.distance! / 1000,
    durationMinutes: route.duration! / 60,
  };
}
