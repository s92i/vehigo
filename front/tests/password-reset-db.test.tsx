// @vitest-environment node
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import type { NextAuthConfig } from "next-auth";
import { NextRequest } from "next/server";
import type { IUser } from "@/models/user.model";
import { expect, it, vi } from "vitest";
import { resetPassword } from "@/features/auth/server/password-reset";
import { POST as requestReset } from "@/app/api/auth/forgot-password/route";
import { POST as submitReset } from "@/app/api/auth/reset-password/route";
import { POST as register } from "@/app/api/auth/register/route";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(), exists: vi.fn(), update: vi.fn(), find: vi.fn(), mail: vi.fn(),
  tasks: [] as Array<() => Promise<void>>, config: null as NextAuthConfig | null,
}));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/sendMail", () => ({ sendMail: mocks.mail }));
vi.mock("@/models/user.model", () => ({ default: { findOneAndUpdate: mocks.claim, exists: mocks.exists, updateOne: mocks.update, findOne: mocks.find } }));
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: (task: () => Promise<void>) => { mocks.tasks.push(task); },
}));
vi.mock("next-auth", () => ({ default: (config: NextAuthConfig) => { mocks.config = config; return {}; }, customFetch: Symbol("customFetch") }));
vi.mock("next-auth/providers/credentials", () => ({ default: (config: unknown) => config }));
vi.mock("next-auth/providers/google", () => ({ default: (config: unknown) => config }));
vi.mock("@/lib/googleOAuthFetch", () => ({ googleOAuthFetch: vi.fn() }));
import "@/auth";

// Real MongoDB and bcrypt, isolated to a temporary collection. Email is mocked.
it.skipIf(process.env.RUN_PASSWORD_RESET_DB_TESTS !== "1")("completes recovery for all account types and roles, including sign-in and session revocation", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { autoIndex: false, serverSelectionTimeoutMS: 5000 }).asPromise();
  const collectionName = `codex_password_reset_check_${randomUUID().replaceAll("-", "")}`;
  const actual = await vi.importActual<typeof import("@/models/user.model")>("@/models/user.model");
  const User = connection.model<IUser>("PasswordResetTestUser", actual.default.schema.clone(), collectionName);
  mocks.claim.mockImplementation((filter, update, options) => User.findOneAndUpdate(filter, update, options));
  mocks.exists.mockImplementation(filter => User.exists(filter));
  mocks.update.mockImplementation((filter, update) => User.updateOne(filter, update));
  mocks.find.mockImplementation(filter => User.findOne(filter));
  mocks.mail.mockResolvedValue(undefined);
  vi.stubEnv("AUTH_URL", "https://vehigo.example");
  vi.stubEnv("BREVO_SMTP_HOST", "smtp-relay.brevo.com");
  vi.stubEnv("BREVO_SMTP_PORT", "587");
  vi.stubEnv("BREVO_SMTP_LOGIN", "test@smtp-brevo.com");
  vi.stubEnv("BREVO_SMTP_KEY", "xsmtpsib-test-key");
  vi.stubEnv("SMTP_EMAIL", "sender@example.com");
  const req = (path: string, body: unknown) => new NextRequest(`https://vehigo.example/api/auth/${path}`, { method: "POST", body: JSON.stringify(body) });
  const askForLink = async (email: string) => {
    const response = await requestReset(req("forgot-password", { email }));
    expect(response.status).toBe(200);
    await mocks.tasks.shift()!();
    return response.json();
  };
  const emailedToken = () => {
    const html = mocks.mail.mock.calls.at(-1)![2] as string;
    const link = new URL(html.match(/href="([^"]+)"/)![1]);
    return new URLSearchParams(link.hash.slice(1)).get("token")!;
  };
  const submit = (token: string, password = "new password") => submitReset(req("reset-password", { token, password, confirmPassword: password }));
  const authorize = (mocks.config!.providers[0] as unknown as { authorize: (credentials: object) => Promise<unknown> }).authorize;
  const jwtCallback = mocks.config!.callbacks!.jwt!;
  // Auth.js omits user on session refresh although its callback type requires it.
  const session = (email: string, version: number) => jwtCallback({ token: { email, sessionVersion: version } } as unknown as Parameters<typeof jwtCallback>[0]);

  try {
    const oldHash = await bcrypt.hash("old password", 10);
    const fixtures = [
      { email: "verified@example.com", password: oldHash, isEmailVerified: true, role: "user" },
      { email: "unverified@example.com", password: oldHash, isEmailVerified: false, role: "user" },
      { email: "google@example.com", isEmailVerified: false, role: "user" },
      { email: "google-verified@example.com", isEmailVerified: true, role: "partner" },
      { email: "null-password@example.com", password: null, isEmailVerified: false, role: "admin" },
      { email: "empty-password@example.com", password: "", isEmailVerified: false, role: "user" },
      { email: "legacy@example.com", password: oldHash, role: "partner" },
      { email: "admin@example.com", password: oldHash, isEmailVerified: true, role: "admin" },
    ];
    for (const fixture of fixtures) {
      mocks.mail.mockClear();
      const { insertedId } = await User.collection.insertOne({ name: "Recovery test", partnerOnboardingSteps: 3, otp: "123456", otpExpiresAt: new Date(Date.now() + 60_000), ...fixture });
      await askForLink(`  ${fixture.email.toUpperCase()}  `);
      expect(mocks.mail).toHaveBeenCalledOnce();
      const token = emailedToken();
      const pending = await User.collection.findOne({ _id: insertedId });
      expect(pending!.isEmailVerified).toBe(fixture.isEmailVerified);
      expect(pending!.password).toBe(fixture.password);
      await askForLink(fixture.email);
      expect(mocks.mail).toHaveBeenCalledOnce();

      expect((await submit(token)).status).toBe(200);
      const recovered = await User.findById(insertedId).select("+passwordResetTokenHash").lean();
      expect(recovered!.isEmailVerified).toBe(true);
      expect(recovered!.role).toBe(fixture.role);
      expect(recovered!.partnerOnboardingSteps).toBe(3);
      expect(recovered!.passwordResetTokenHash).toBeUndefined();
      expect(recovered!.otp).toBeUndefined();
      expect(recovered!.otpExpiresAt).toBeUndefined();
      expect(await authorize({ email: fixture.email, password: "old password" })).toBeNull();
      expect(await authorize({ email: fixture.email, password: "new password" })).toMatchObject({ id: insertedId.toString(), role: fixture.role });
      expect(await session(fixture.email, 0)).toBeNull();
      expect(await session(fixture.email, 1)).toMatchObject({ id: insertedId.toString() });
      expect((await submit(token)).status).toBe(400);
    }

    const email = fixtures[0].email;
    await askForLink(email);
    const firstToken = emailedToken();
    await User.updateOne({ email }, { $set: { passwordResetRequestedAt: new Date(Date.now() - 61_000) } });
    await askForLink(email);
    const replacementToken = emailedToken();
    expect(replacementToken).not.toBe(firstToken);
    expect((await submit(firstToken)).status).toBe(400);
    const concurrent = await Promise.all([submit(replacementToken), submit(replacementToken)]);
    expect(concurrent.map(response => response.status).sort()).toEqual([200, 400]);
    await askForLink(email);
    const expiredToken = emailedToken();
    await User.updateOne({ email }, { $set: { passwordResetExpiresAt: new Date(Date.now() - 1000) } });
    expect((await submit(expiredToken)).status).toBe(400);

    mocks.mail.mockClear();
    const missing = await askForLink("missing@example.com");
    expect(missing).toEqual(await askForLink(email));
    expect(mocks.mail).not.toHaveBeenCalled();

    // Signup reads an unverified account, then recovery finishes before it saves.
    await User.create({ name: "Pending signup", email: "race@example.com", password: oldHash, isEmailVerified: false });
    await askForLink("race@example.com");
    const raceToken = emailedToken();
    mocks.claim.mockImplementationOnce(async (filter, update, options) => {
      expect(await resetPassword(raceToken, "recovered password")).toBe(true);
      return User.findOneAndUpdate(filter, update, options);
    });
    mocks.mail.mockClear();
    const registration = await register(req("register", { name: "Signup retry", email: "race@example.com", password: "overwriting password" }));
    expect(registration.status).toBe(409);
    expect(mocks.mail).not.toHaveBeenCalled();
    expect(await authorize({ email: "race@example.com", password: "recovered password" })).not.toBeNull();
    expect(await authorize({ email: "race@example.com", password: "overwriting password" })).toBeNull();
  } finally {
    vi.unstubAllEnvs();
    try {
      expect(User.collection.name).toBe(collectionName);
      await User.collection.drop();
    } finally {
      await connection.close();
    }
  }
}, 60000);
