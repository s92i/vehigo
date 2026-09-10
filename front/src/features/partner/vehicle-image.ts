export const MAX_VEHICLE_IMAGE_BYTES = 5 * 1024 * 1024;
export const VEHICLE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function vehicleImageError(file: Blob): string | null {
  if (!file.size) return "Choose a non-empty image.";
  if (file.size > MAX_VEHICLE_IMAGE_BYTES) return "Choose an image no larger than 5 MB.";
  if (!VEHICLE_IMAGE_TYPES.includes(file.type)) return "Choose a JPEG, PNG, or WebP image.";
  return null;
}

export async function saveVehiclePhoto(file: File): Promise<string> {
  const body = new FormData();
  body.set("image", file);
  const response = await fetch("/api/partner/vehicle/image", { method: "POST", body });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Unable to upload vehicle photo. Please try again.");
  return data.imageUrl;
}
