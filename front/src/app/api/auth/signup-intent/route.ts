import { NextResponse } from "next/server";
import { isSignupRole, SIGNUP_ROLE_COOKIE } from "@/features/auth/signup-role";

// This preference applies only when Google creates a new account.
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) {
    return NextResponse.json({ message: "Invalid request origin." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!isSignupRole(body?.role)) {
    return NextResponse.json({ message: "Choose user or partner." }, { status: 400 });
  }
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(SIGNUP_ROLE_COOKIE, body.role, {
    httpOnly: true,
    secure: new URL(req.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
