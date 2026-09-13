import { createHmac, timingSafeEqual } from "node:crypto";

// Domain-separated, per-trip PIN. No plaintext PIN is persisted or sent to partners.
export function pickupPin(id: string): string {
  const secret = process.env.AUTH_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Pickup PIN requires the authentication secret.");
  const bytes = createHmac("sha256", secret).update(`vehigo:pickup-pin:v1:${id.toLowerCase()}`).digest();
  return String(bytes.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

export function matchesPickupPin(id: string, candidate: string): boolean {
  return /^\d{6}$/.test(candidate) && timingSafeEqual(Buffer.from(candidate), Buffer.from(pickupPin(id)));
}
