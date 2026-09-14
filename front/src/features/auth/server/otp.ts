import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import connectDb from "@/lib/db";
import { getWhatsappConfig, sendWhatsapp } from "@/lib/sendWhatsapp";
import { MessageDeliveryError } from "@/lib/vonageMessages";
import { getMailConfig } from "@/lib/mail-config";
import { sendMail } from "@/lib/sendMail";
import User from "@/models/user.model";
import { AuthChallenge, AuthRateLimit } from "@/models/auth-challenge.model";

export class OtpError extends Error {
  constructor(message: string, public status = 400, public retryAfter?: number) { super(message); }
}
type Channel = "email" | "whatsapp";
const channelLabel = (channel: Channel) => channel === "whatsapp" ? "WhatsApp" : "Email";
const LIFETIME = 10 * 60_000;
const COOLDOWN = 60_000;
const INVALID = "Invalid or expired code. Request a new code if needed.";
const isId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function normalizePhone(value: unknown) {
  const phone = typeof value === "string" ? value.trim().replace(/[ ()-]/g, "") : "";
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new OtpError("Enter an international phone number, including + and country code.");
  return phone;
}
function emailOf(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OtpError("Enter a valid email address.");
  return email;
}
function channelOf(value: unknown): Channel {
  if (value !== "email" && value !== "whatsapp") throw new OtpError("Choose email or WhatsApp verification.");
  return value;
}
function passwordOf(value: unknown) {
  if (typeof value !== "string" || value.length < 6 || Buffer.byteLength(value, "utf8") > 72) throw new OtpError("Password must be at least 6 characters and at most 72 UTF-8 bytes.");
  return value;
}
export function hashOtp(id: string, code: string) {
  const secret = process.env.AUTH_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Authentication secret is required.");
  return createHmac("sha256", secret).update(`${id}:${code}`).digest("hex");
}
// Shared counters survive process restarts; delayed TTL deletion cannot extend
// a lockout, because the time window is part of each counter's primary key.
export async function limitOtp(key: string, max: number, windowMs = LIFETIME) {
  if (windowMs === COOLDOWN && key.startsWith("cooldown:")) {
    const id = createHash("sha256").update(key).digest("hex");
    try {
      await AuthRateLimit.findOneAndUpdate({ _id: id, expiresAt: { $lte: new Date() } },
        { $set: { count: 1, expiresAt: new Date(Date.now() + COOLDOWN) } }, { upsert: true });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      throw new OtpError("Please wait one minute before requesting another code.", 429, 60);
    }
    return;
  }
  const window = Math.floor(Date.now() / windowMs);
  const id = createHash("sha256").update(`${key}:${window}`).digest("hex");
  let counter;
  try {
    counter = await AuthRateLimit.findOneAndUpdate({ _id: id }, {
      $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * windowMs) },
    }, { upsert: true, returnDocument: "after" });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    counter = await AuthRateLimit.findOneAndUpdate({ _id: id }, { $inc: { count: 1 } }, { returnDocument: "after" });
  }
  if (!counter || counter.count > max) throw new OtpError("Too many attempts. Please try again later.", 429, Math.ceil(((window + 1) * windowMs - Date.now()) / 1000));
}
function configured(channel: Channel) {
  try { if (channel === "whatsapp") getWhatsappConfig(); else getMailConfig(); }
  catch { throw new OtpError(`${channelLabel(channel)} verification is temporarily unavailable. Please choose another method.`, 503); }
}
async function delivery(channel: Channel, destination: string, code: string) {
  try {
    if (channel === "whatsapp") return await sendWhatsapp(destination, code);
    else await sendMail(destination, "Your Vehigo verification code", `<h2>Your verification code is ${code}</h2><p>It expires in 10 minutes. Do not share this code.</p>`);
  } catch (error) {
    throw new OtpError(error instanceof MessageDeliveryError ? error.message : "We couldn't send your code. Please try again or choose another method.", 503);
  }
}
function publicChallenge(challenge: { _id: string; channel: Channel; destination: string; sentAt: Date; expiresAt: Date }) {
  const destination = challenge.channel !== "email" ? `+•••• ${challenge.destination.slice(-4)}` : challenge.destination.replace(/^(.).*(@.*)$/, "$1•••$2");
  return { challengeId: challenge._id, channel: challenge.channel, destination, expiresAt: challenge.expiresAt.toISOString(), resendAt: new Date(challenge.sentAt.getTime() + COOLDOWN).toISOString() };
}
async function issue(data: { purpose: "signup" | "login" | "recovery"; channel: Channel; email: string; destination: string; name?: string; role?: "user" | "partner"; password?: string; userId?: unknown; sessionVersion?: number }) {
  configured(data.channel);
  await limitOtp(`destination:${data.destination}`, 5);
  await limitOtp(`cooldown:${data.destination}`, 1, COOLDOWN);
  await limitOtp("global-delivery", 200, 60 * 60_000);
  const id = randomBytes(32).toString("hex");
  const code = randomInt(100000, 1000000).toString();
  const now = new Date();
  const challenge = await AuthChallenge.create({ ...data, _id: id, codeHash: hashOtp(id, code), sentAt: now, expiresAt: new Date(now.getTime() + LIFETIME), deleteAt: new Date(now.getTime() + 24 * 60 * 60_000) });
  try {
    const receipt = await delivery(data.channel, data.destination, code);
    await AuthChallenge.updateOne({ _id: id, consumed: false }, { $set: { ready: true, ...(receipt ? { messageId: receipt.messageId } : {}) } });
  } catch (error) {
    await AuthChallenge.deleteOne({ _id: id });
    throw error;
  }
  return publicChallenge(challenge);
}
export async function startSignup(body: Record<string, unknown>) {
  const role = body.role === undefined ? "user" : body.role;
  if (role !== "user" && role !== "partner") throw new OtpError("Choose user or partner.");
  const email = emailOf(body.email);
  const password = passwordOf(body.password);
  const channel = channelOf(body.channel ?? "email");
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) throw new OtpError("Enter a name of at most 100 characters.");
  const destination = channel !== "email" ? normalizePhone(body.phone) : email;
  configured(channel);
  await connectDb();
  await limitOtp(`signup:${email}`, 10);
  await limitOtp("global-signup", 1000, 60 * 60_000);
  if (await User.exists({ email })) throw new OtpError("An account already uses this email. Sign in or reset your password.", 409);
  return issue({ purpose: "signup", email, channel, destination, name, role, password: await bcrypt.hash(password, 10) });
}
export async function startLogin(body: Record<string, unknown>) {
  const email = emailOf(body.email);
  const password = passwordOf(body.password);
  await connectDb();
  await limitOtp(`login:${email}`, 10);
  await limitOtp("global-login", 1000, 60 * 60_000);
  const user = await User.findOne({ email });
  const matches = await bcrypt.compare(password, user?.password || "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy");
  if (!user?.password || !matches) throw new OtpError("Invalid email or password. Google accounts can use Continue with Google.", 401);
  const channel = channelOf(body.channel === "auto" || body.channel == null ? (user.preferredOtpChannel === "email" || user.preferredOtpChannel === "whatsapp" ? user.preferredOtpChannel : (user.verifiedPhoneNumber ? "whatsapp" : "email")) : body.channel);
  if (channel !== "email" && !user.verifiedPhoneNumber) throw new OtpError("This account has no verified phone number. Choose email.");
  return issue({ purpose: "login", email, channel, destination: channel !== "email" ? user.verifiedPhoneNumber! : email, userId: user._id, sessionVersion: user.sessionVersion ?? 0 });
}
export async function resendOtp(body: Record<string, unknown>) {
  if (!isId(body.challengeId)) throw new OtpError(INVALID);
  await connectDb();
  const old = await AuthChallenge.findById(body.challengeId);
  if (!old || !["email", "whatsapp"].includes(old.channel) || old.consumed || old.deleteAt <= new Date()) throw new OtpError(INVALID);
  if (old.attempts >= 5) throw new OtpError("Too many incorrect codes. Start sign-in or signup again.", 429);
  configured(old.channel);
  const remaining = Math.ceil((old.sentAt.getTime() + COOLDOWN - Date.now()) / 1000);
  if (remaining > 0) throw new OtpError("Please wait before requesting another code.", 429, remaining);
  await limitOtp(`destination:${old.destination}`, 5);
  await limitOtp(`cooldown:${old.destination}`, 1, COOLDOWN);
  await limitOtp("global-delivery", 200, 60 * 60_000);
  const code = randomInt(100000, 1000000).toString();
  const now = new Date();
  const codeHash = hashOtp(old._id, code);
  const challenge = await AuthChallenge.findOneAndUpdate({ _id: old._id, consumed: false, attempts: { $lt: 5 }, sentAt: old.sentAt }, { $set: { codeHash, ready: false, sentAt: now, expiresAt: new Date(now.getTime() + LIFETIME) } }, { returnDocument: "after" });
  if (!challenge) throw new OtpError("A new code was already requested. Please use the latest code.", 409);
  // Resends do not reset the attempt budget or extend the pending signup's life.
  const receipt = await delivery(challenge.channel, challenge.destination, code);
  await AuthChallenge.updateOne({ _id: old._id, codeHash, consumed: false }, { $set: { ready: true, ...(receipt ? { messageId: receipt.messageId } : {}) } });
  return publicChallenge(challenge);
}
// Only the Auth.js provider verifies and consumes a code to create a session.
export async function authenticateOtp(credentials: Partial<Record<string, unknown>>) {
  const challenge = await consumeOtp(credentials, ["signup", "login"]);
  if (!challenge) return null;
  let user;
  if (challenge.purpose === "signup") {
    try {
      user = await User.create({ name: challenge.name, email: challenge.email, role: challenge.role === "partner" ? "partner" : "user", password: challenge.password, isEmailVerified: challenge.channel === "email", preferredOtpChannel: challenge.channel, ...(challenge.channel !== "email" ? { verifiedPhoneNumber: challenge.destination, mobileNumber: challenge.destination } : {}) });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return null;
      throw error;
    }
  } else {
    user = await User.findOneAndUpdate({ _id: challenge.userId, email: challenge.email, ...(challenge.channel !== "email" ? { verifiedPhoneNumber: challenge.destination } : {}), $expr: { $eq: [{ $ifNull: ["$sessionVersion", 0] }, challenge.sessionVersion] } },
      { $set: challenge.channel === "email" ? { isEmailVerified: true } : { verifiedPhoneNumber: challenge.destination }, $unset: { otp: 1, otpExpiresAt: 1 } }, { returnDocument: "after" });
  }
  if (!user) return null;
  await AuthChallenge.updateOne({ _id: challenge._id }, { $unset: { password: 1 } });
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role, sessionVersion: user.sessionVersion ?? 0 };
}

async function consumeOtp(credentials: Partial<Record<string, unknown>>, purposes: string[]) {
  if (!isId(credentials.challengeId) || typeof credentials.otp !== "string" || !/^\d{6}$/.test(credentials.otp)) return null;
  await connectDb();
  const filter = { _id: credentials.challengeId, purpose: { $in: purposes }, channel: { $in: ["email", "whatsapp"] }, ready: true, consumed: false, attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } };
  const attempted = await AuthChallenge.findOneAndUpdate(filter, { $inc: { attempts: 1 } }, { returnDocument: "after" }).select("+codeHash +password");
  if (!attempted) return null;
  const codeHash = hashOtp(credentials.challengeId, credentials.otp);
  const storedHash = Buffer.from(attempted.codeHash ?? "", "hex");
  const submittedHash = Buffer.from(codeHash, "hex");
  if (storedHash.length !== submittedHash.length || !timingSafeEqual(storedHash, submittedHash)) return null;
  const challenge = await AuthChallenge.findOneAndUpdate({ _id: attempted._id, channel: { $in: ["email", "whatsapp"] }, codeHash, consumed: false, ready: true, expiresAt: { $gt: new Date() } }, { $set: { consumed: true, ready: false }, $unset: { codeHash: 1 } }, { returnDocument: "after" }).select("+password");
  return challenge;
}

export async function startPhoneRecovery(body: Record<string, unknown>) {
  const email = emailOf(body.email);
  const phone = normalizePhone(body.phone);
  const channel = channelOf(body.channel ?? "whatsapp");
  if (channel === "email") throw new OtpError("Choose WhatsApp recovery.");
  configured(channel);
  await connectDb();
  await limitOtp(`recovery:${email}`, 5);
  await limitOtp("global-recovery", 200, 60 * 60_000);
  const user = await User.findOne({ email, verifiedPhoneNumber: phone });
  if (!user) {
    // Return the same public shape without exposing whether this pair matched.
    const now = new Date();
    return publicChallenge({ _id: randomBytes(32).toString("hex"), channel, destination: phone, sentAt: now, expiresAt: new Date(now.getTime() + LIFETIME) });
  }
  return issue({ purpose: "recovery", channel, email, destination: phone, userId: user._id, sessionVersion: user.sessionVersion ?? 0 });
}

export async function resetPasswordByPhone(body: Record<string, unknown>) {
  const password = passwordOf(body.password);
  if (password !== body.confirmPassword) throw new OtpError("Passwords do not match.");
  const challenge = await consumeOtp(body, ["recovery"]);
  if (!challenge) throw new OtpError(INVALID);
  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await User.updateOne({ _id: challenge.userId, email: challenge.email, verifiedPhoneNumber: challenge.destination,
    $expr: { $eq: [{ $ifNull: ["$sessionVersion", 0] }, challenge.sessionVersion] } }, {
    $set: { password: hashedPassword }, $inc: { sessionVersion: 1 },
    $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, passwordResetRequestedAt: 1, otp: 1, otpExpiresAt: 1 },
  });
  if (result.modifiedCount !== 1) throw new OtpError(INVALID);
  return { message: "Your password has been reset. Sign in with your new password." };
}
export async function otpRoute(req: Request, action: (body: Record<string, unknown>) => Promise<unknown>, status = 200) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) throw new OtpError("Invalid request origin.", 403);
    const raw = await req.text();
    if (raw.length > 4096) throw new OtpError("Request is too large.", 413);
    let body;
    try { body = JSON.parse(raw); } catch { throw new OtpError("Invalid request body."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new OtpError("Invalid request body.");
    return Response.json(await action(body), { status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const known = error instanceof OtpError;
    return Response.json({ message: known ? error.message : "Verification is unavailable. Please try again.", ...(known && error.retryAfter ? { retryAfter: error.retryAfter } : {}) },
      { status: known ? error.status : 503, headers: { "Cache-Control": "no-store", ...(known && error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {}) } });
  }
}
