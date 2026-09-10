import { otpRoute, resendOtp } from "@/features/auth/server/otp";
export const runtime = "nodejs";
export async function POST(req: Request) { return otpRoute(req, resendOtp); }
