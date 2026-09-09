import { INVALID_RESET_MESSAGE, resetPassword } from "@/features/auth/server/password-reset";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) {
    return Response.json({ message: INVALID_RESET_MESSAGE }, { status: 400 });
  }
  if (typeof body.password !== "string" || body.password.length < 6) {
    return Response.json({ message: "Password must contain at least 6 characters." }, { status: 400 });
  }
  if (Buffer.byteLength(body.password, "utf8") > 72) {
    return Response.json({ message: "Password is too long. Please use fewer characters." }, { status: 400 });
  }
  if (body.password !== body.confirmPassword) {
    return Response.json({ message: "Passwords do not match." }, { status: 400 });
  }

  try {
    if (!(await resetPassword(body.token, body.password))) {
      return Response.json({ message: INVALID_RESET_MESSAGE }, { status: 400 });
    }
    return Response.json({ message: "Your password has been reset. Sign in with your new password." }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Password reset could not be completed.");
    return Response.json({ message: "Unable to reset your password right now. Please try again." }, { status: 503 });
  }
}
