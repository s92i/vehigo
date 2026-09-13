import { requireAdmin, rideDetail } from "@/features/admin/operations/server";
import { failure, json } from "@/features/rides/server";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try { await requireAdmin(); return json({ ride: await rideDetail((await context.params).id) }); }
  catch (error) { return failure(error); }
}
