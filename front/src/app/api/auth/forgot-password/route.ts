import { after } from "next/server";
import { getMailConfig } from "@/lib/mail-config";
import { getResetOrigin, RESET_REQUEST_MESSAGE, sendPasswordReset } from "@/features/auth/server/password-reset";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ message: "Enter a valid email address." }, { status: 400 });
  }

  try {
    const origin = getResetOrigin();
    getMailConfig();
    after(async () => {
      try {
        await sendPasswordReset(email, origin);
      } catch {
        // Do not log credentials, reset tokens, or email addresses.
        console.error("Password reset request could not be delivered.");
      }
    });
    return Response.json({ message: RESET_REQUEST_MESSAGE }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ message: "Password reset is unavailable right now. Please try again later." }, { status: 503 });
  }
}
