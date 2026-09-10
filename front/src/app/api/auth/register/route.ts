import { otpRoute, startSignup } from "@/features/auth/server/otp";
export const runtime = "nodejs";
export async function POST(req: Request) { return otpRoute(req, startSignup, 201); }
