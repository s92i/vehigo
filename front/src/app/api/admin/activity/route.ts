import { requireAdmin, readFilters, activityList } from "@/features/admin/operations/server";
import { failure, json } from "@/features/rides/server";
export async function GET(request: Request) {
  try { await requireAdmin(); return json(await activityList(readFilters(new URL(request.url).searchParams))); }
  catch (error) { return failure(error); }
}
