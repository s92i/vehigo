import { onboardingErrorResponse, requireOnboardingUser } from "@/features/partner/onboarding/server/current-user";
import { MAX_VEHICLE_IMAGE_BYTES, vehicleImageError } from "@/features/partner/vehicle-image";
import { deleteVehicleImage, uploadVehicleImage } from "@/lib/tigris";
import Vehicle from "@/models/vehicle.model";

export const runtime = "nodejs";

async function cleanup(key: string) {
  try { await deleteVehicleImage(key); }
  catch (error) { console.error("Unable to clean up vehicle photo", error); }
}

export async function POST(request: Request) {
  let uploadedKey: string | undefined;
  let saved = false;
  try {
    const user = await requireOnboardingUser({ allowedRoles: ["partner"], minimumCompletedStep: 1 });
    if (Number(request.headers.get("content-length")) > MAX_VEHICLE_IMAGE_BYTES + 64 * 1024) {
      return Response.json({ message: "Choose an image no larger than 5 MB." }, { status: 413 });
    }
    const vehicle = await Vehicle.findOne({ owner: user._id });
    if (!vehicle) return Response.json({ message: "Save your vehicle details before adding a photo." }, { status: 409 });
    let data: FormData;
    try { data = await request.formData(); }
    catch { return Response.json({ message: "Provide an image upload." }, { status: 400 }); }
    const file = data.get("image");
    if (!(file instanceof Blob)) return Response.json({ message: "Choose a vehicle image." }, { status: 400 });
    const error = vehicleImageError(file);
    if (error) return Response.json({ message: error }, { status: file.size > MAX_VEHICLE_IMAGE_BYTES ? 413 : 400 });
    const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
    const contentType = starts([0xff, 0xd8, 0xff]) ? "image/jpeg"
      : starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? "image/png"
      : starts([0x52, 0x49, 0x46, 0x46]) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP" ? "image/webp" : null;
    if (!contentType || contentType !== file.type) {
      return Response.json({ message: "Choose a valid JPEG, PNG, or WebP image." }, { status: 400 });
    }
    uploadedKey = await uploadVehicleImage(file, String(user._id), contentType);
    const previousKey = vehicle.imageObjectKey;
    const imageUrl = `/api/vehicles/${vehicle._id}/image?v=${uploadedKey.split("/").pop()}`;
    // Photo updates do not change registration details or reset partner onboarding.
    await Vehicle.updateOne({ _id: vehicle._id, owner: user._id }, { $set: { imageObjectKey: uploadedKey, imageUrl } }, { runValidators: true });
    saved = true;
    if (previousKey) await cleanup(previousKey);
    return Response.json({ imageUrl }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (uploadedKey && !saved) await cleanup(uploadedKey);
    return onboardingErrorResponse(error, "Unable to upload vehicle photo. Please try again.");
  }
}
