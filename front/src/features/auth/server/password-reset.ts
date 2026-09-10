import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import connectDb from "@/lib/db";
import { sendMail } from "@/lib/sendMail";
import User from "@/models/user.model";

export const RESET_REQUEST_MESSAGE =
  "If an account exists for that email, you’ll receive a password reset link. Check your inbox and spam folder.";
export const INVALID_RESET_MESSAGE =
  "This reset link is invalid or has expired. Please request a new link.";

const RESET_LIFETIME_MS = 30 * 60 * 1000;
const RESET_COOLDOWN_MS = 60 * 1000;

export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getResetOrigin() {
  const configured = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  const url = new URL(configured || (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000"));
  if (
    !["http:", "https:"].includes(url.protocol) || url.username || url.password ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:")
  ) {
    throw new Error("Configure AUTH_URL with the public HTTPS application URL.");
  }
  return url.origin;
}

// Run after the generic response so account lookup and mail delivery timing do
// not disclose whether an address is registered. The database claim also limits
// concurrent requests across application instances to one email per minute.
export async function sendPasswordReset(email: string, origin: string) {
  await connectDb();
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(token);
  const now = new Date();
  const user = await User.findOneAndUpdate(
    {
      email: email.trim().toLowerCase(),
      // Never recover an phone-verified account through an unverified mailbox.
      $and: [{ $or: [{ verifiedPhoneNumber: null }, { isEmailVerified: true }] }],
      $or: [
        { passwordResetRequestedAt: null },
        { passwordResetRequestedAt: { $lte: new Date(now.getTime() - RESET_COOLDOWN_MS) } },
      ],
    },
    { $set: {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: new Date(now.getTime() + RESET_LIFETIME_MS),
      passwordResetRequestedAt: now,
    } },
    { returnDocument: "after" },
  ).select("_id email");

  if (!user) return;

  // A fragment keeps the secret out of HTTP access logs and referrer headers.
  const link = new URL("/reset-password", origin);
  link.hash = new URLSearchParams({ token }).toString();
  const escapedLink = link.toString().replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  try {
    await sendMail(user.email, "Reset your Vehigo password", [
      "<h2>Reset your password</h2>",
      "<p>Use the link below to choose a new Vehigo password. It expires in 30 minutes and can only be used once.</p>",
      "<p>If you signed up with Google, this adds a password to your Vehigo account. You can still sign in with Google.</p>",
      `<p><a href="${escapedLink}">Reset password</a></p>`,
      "<p>If you didn’t request this, you can ignore this email. Your password has not changed.</p>",
    ].join(""));
  } catch {
    // Never clear a newer request if this delivery failed after another resend.
    await User.updateOne(
      { _id: user._id, passwordResetTokenHash: tokenHash },
      { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, passwordResetRequestedAt: 1 } },
    );
    throw new Error("Password reset email delivery failed.");
  }
}

export async function resetPassword(token: string, password: string) {
  await connectDb();
  const filter = {
    passwordResetTokenHash: hashResetToken(token),
    $and: [{ $or: [{ verifiedPhoneNumber: null }, { isEmailVerified: true }] }],
    passwordResetExpiresAt: { $gt: new Date() },
  };
  // Avoid expensive password hashing for invalid tokens.
  if (!(await User.exists(filter))) return false;
  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await User.updateOne(
    { ...filter, passwordResetExpiresAt: { $gt: new Date() } },
    {
      $set: { password: hashedPassword, isEmailVerified: true },
      $inc: { sessionVersion: 1 },
      $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, passwordResetRequestedAt: 1, otp: 1, otpExpiresAt: 1 },
    },
  );
  // Checking and consuming the token in the same update prevents replay, even
  // when two password submissions arrive at the same time.
  return result.modifiedCount === 1;
}
