import { tripHistory } from "@/features/rides/history-server";
export async function GET(request: Request) { return tripHistory(request, "partner"); }
