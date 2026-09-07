import { isVehicleType, type VehicleType } from "@/features/partner/onboarding/validation";
import { readPosition, type Coordinates } from "./trip";

export const VEHICLE_OPTIONS = [
  { id: "bike", label: "Bike", description: "Quick & affordable", plural: "Bike" },
  { id: "auto", label: "Auto", description: "Easy everyday trips", plural: "Auto" },
  { id: "car", label: "Car", description: "A comfortable ride", plural: "Car" },
  { id: "loading", label: "Cargo", description: "Small moves & deliveries", plural: "Cargo" },
  { id: "truck", label: "Truck", description: "Larger loads", plural: "Truck" },
] as const;

export type LocationValue = { text: string; position: Coordinates | null };
export type BookingDraft = { vehicle: VehicleType | ""; mobile: string; pickup: LocationValue; drop: LocationValue };
export type BookingErrors = Partial<Record<keyof BookingDraft, string>>;

export function compactAddress(parts: (string | undefined)[]): string {
  const unique = new Map<string, string>();
  for (const part of parts) {
    const value = part?.trim();
    if (value && !unique.has(value.toLowerCase())) unique.set(value.toLowerCase(), value);
  }
  return [...unique.values()].join(", ");
}

export function normalizeContact(value: string): string {
  return (value.trim().startsWith("+") ? "+" : "") + value.replace(/\D/g, "").slice(0, 15);
}

export function isContactValid(value: string): boolean {
  return /^(?:\d{10}|\+[1-9]\d{7,14})$/.test(value);
}

export function readBooking(params: Pick<URLSearchParams, "get">): BookingDraft {
  const vehicle = params.get("vehicle") ?? "";
  const location = (prefix: "pickup" | "drop"): LocationValue => {
    const text = compactAddress((params.get(prefix) ?? "").split(","));
    return { text, position: text ? readPosition(params, prefix) : null };
  };
  return { vehicle: isVehicleType(vehicle) ? vehicle : "", mobile: normalizeContact(params.get("mobile") ?? ""), pickup: location("pickup"), drop: location("drop") };
}

export function validateBooking(draft: BookingDraft): BookingErrors {
  const errors: BookingErrors = {};
  if (!draft.vehicle || !isVehicleType(draft.vehicle)) errors.vehicle = "Choose a vehicle type for your trip.";
  if (!isContactValid(draft.mobile)) errors.mobile = "Enter a 10-digit local number, or include your country code (for example, +213…).";
  for (const field of ["pickup", "drop"] as const) {
    const { text, position } = draft[field];
    if (!text.trim() || !position || !Number.isFinite(position[0]) || !Number.isFinite(position[1]) || Math.abs(position[0]) > 90 || Math.abs(position[1]) > 180) {
      errors[field] = `Select a ${field === "pickup" ? "pickup" : "drop-off"} address from the suggestions.`;
    }
  }
  if (!errors.pickup && !errors.drop && draft.pickup.position?.every((value, index) => value === draft.drop.position?.[index])) {
    errors.drop = "Choose a drop-off that is different from your pickup.";
  }
  return errors;
}

export function bookingQuery(draft: BookingDraft): string {
  const params = new URLSearchParams({ vehicle: draft.vehicle, mobile: draft.mobile, pickup: draft.pickup.text, drop: draft.drop.text });
  for (const field of ["pickup", "drop"] as const) {
    const position = draft[field].position;
    if (position) { params.set(`${field}lat`, String(position[0])); params.set(`${field}lon`, String(position[1])); }
  }
  return params.toString();
}

export type Place = LocationValue & { id: string };
export function parsePlaces(data: unknown): Place[] {
  const features = (data as { features?: unknown[] })?.features;
  if (!Array.isArray(features)) return [];
  const results = new Map<string, Place>();
  for (const feature of features) {
    const item = feature as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown[] } };
    const properties = item?.properties;
    const point = item?.geometry?.coordinates;
    if (!properties || !point || typeof point[0] !== "number" || typeof point[1] !== "number" || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) continue;
    const text = compactAddress(["name", "street", "city", "state", "country"].map(key => typeof properties[key] === "string" ? properties[key] as string : undefined));
    if (!text) continue;
    const id = `${point[1]},${point[0]}:${text}`;
    results.set(id, { id, text, position: [point[1], point[0]] });
  }
  return [...results.values()];
}
