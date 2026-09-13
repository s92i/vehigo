import { requireAdmin, readFilters, overview } from "@/features/admin/operations/server";
import { failure, json } from "@/features/rides/server";
export async function GET(request: Request) {
  try { await requireAdmin(); return json(await overview(readFilters(new URL(request.url).searchParams))); }
  catch (error) { return failure(error); }
}
