import { auth } from "@/auth";
import connectDb from "@/lib/db";
import { getVehicleImage, isVehicleImageKey } from "@/lib/tigris";
import Vehicle from "@/models/vehicle.model";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user?.email) return new Response(null, { status: 401 });
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return new Response(null, { status: 404 });
    await connectDb();
    const vehicle = await Vehicle.findById(id).select("imageObjectKey").lean();
    if (!isVehicleImageKey(vehicle?.imageObjectKey)) return new Response(null, { status: 404 });
    const object = await getVehicleImage(vehicle.imageObjectKey);
    if (!object.Body) return new Response(null, { status: 404 });
    const bytes = await object.Body.transformToByteArray();
    return new Response(new Uint8Array(bytes).buffer, { headers: {
      "Content-Type": object.ContentType || "application/octet-stream",
      "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response(null, { status: 503 }); }
}
