import { requireAdmin, readFilters, rideList } from "@/features/admin/operations/server";
import { failure, json } from "@/features/rides/server";
export async function GET(request: Request) {
  try { await requireAdmin(); return json(await rideList(readFilters(new URL(request.url).searchParams))); }
  catch (error) { return failure(error); }
}
