// @vitest-environment node
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { expect, it, vi } from "vitest";

type TestRecord = { [key: string]: unknown; password: string; codeHash: string; isEmailVerified: boolean };
const mocks = vi.hoisted(() => ({ models: {} as Record<string, mongoose.Model<TestRecord>>, whatsapp: vi.fn(), mail: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/sendWhatsapp", () => ({ getWhatsappConfig: vi.fn(), sendWhatsapp: mocks.whatsapp }));
vi.mock("@/lib/sendMail", () => ({ sendMail: mocks.mail }));
vi.mock("@/lib/mail-config", () => ({ getMailConfig: vi.fn() }));
vi.mock("@/models/user.model", () => ({ default: new Proxy({}, { get: (_, key) => {
  const value = Reflect.get(mocks.models.user, key); return typeof value === "function" ? value.bind(mocks.models.user) : value;
} }) }));
vi.mock("@/models/auth-challenge.model", () => Object.fromEntries(["AuthChallenge", "AuthRateLimit"].map(name => [name, new Proxy({}, { get: (_, key) => {
  const value = Reflect.get(mocks.models[name], key); return typeof value === "function" ? value.bind(mocks.models[name]) : value;
} })])));
import { authenticateOtp, hashOtp, limitOtp, normalizePhone, otpRoute, resendOtp, startLogin, startSignup, startPhoneRecovery, resetPasswordByPhone } from "@/features/auth/server/otp";
import { sendPasswordReset, resetPassword } from "@/features/auth/server/password-reset";

it("validates phone numbers and rejects password-only authorization before database access", async () => {
  expect(normalizePhone("+49 (151) 234-56789")).toBe("+4915123456789");
  expect(() => normalizePhone("015123456789")).toThrow("international");
  expect(await authenticateOtp({ email: "user@example.com", password: "password" })).toBeNull();
  expect(await authenticateOtp({ challengeId: { $ne: null }, otp: "123456" })).toBeNull();
});
it("rejects malformed, oversized and cross-origin requests before dispatch", async () => {
  const action = vi.fn();
  for (const body of ["null", "[]", "{", "x".repeat(5000)]) {
    expect((await otpRoute(new Request("https://vehigo.test/api/auth/register", { method: "POST", body }), action)).status).toBeGreaterThanOrEqual(400);
  }
  expect((await otpRoute(new Request("https://vehigo.test/api/auth/register", { method: "POST", body: "{}", headers: { origin: "https://other.test" } }), action)).status).toBe(403);
  expect(action).not.toHaveBeenCalled();
});

it("rejects retired SMS signup and recovery requests", async () => {
  const body = { name: "Rider", email: "rider@example.com", password: "secure password", phone: "+4915123456789", channel: "sms" };
  await expect(startSignup(body)).rejects.toMatchObject({ status: 400 });
  await expect(startPhoneRecovery(body)).rejects.toMatchObject({ status: 400 });
});

it("rejects invalid and privileged signup roles before database access", async () => {
  for (const role of ["admin", "driver", "", null, { $ne: "user" }]) {
    await expect(startSignup({ name: "Test", email: "test@example.com", password: "password", role })).rejects.toMatchObject({ status: 400 });
  }
});

it.skipIf(process.env.RUN_OTP_DB_TESTS !== "1")("verifies complete signup/login/recovery and atomic security boundaries with real MongoDB", async () => {
  if (!process.env.MONGODB_URI) loadEnvFile(".env.local");
  const connection = await mongoose.createConnection(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 5000 }).asPromise();
  const prefix = `codex_otp_${randomUUID().replaceAll("-", "")}`;
  const userModule = await vi.importActual<typeof import("@/models/user.model")>("@/models/user.model");
  const authModule = await vi.importActual<typeof import("@/models/auth-challenge.model")>("@/models/auth-challenge.model");
  mocks.models.user = connection.model<TestRecord>("OtpUser", userModule.default.schema.clone(), `${prefix}_users`);
  mocks.models.AuthChallenge = connection.model<TestRecord>("OtpChallenge", authModule.AuthChallenge.schema.clone(), `${prefix}_challenges`);
  mocks.models.AuthRateLimit = connection.model<TestRecord>("OtpLimit", authModule.AuthRateLimit.schema.clone(), `${prefix}_limits`);
  const { user: User, AuthChallenge: Challenge, AuthRateLimit: Limit } = mocks.models;
  vi.stubEnv("AUTH_SECRET", "test-otp-secret");
  mocks.whatsapp.mockResolvedValue({ messageId: "11111111-2222-3333-4444-555555555555" });
  mocks.mail.mockResolvedValue(undefined);
  const input = { name: "Rider", email: "rider@example.com", password: "secure password", channel: "whatsapp", phone: "+4915123456789" };
  const whatsappCode = () => mocks.whatsapp.mock.calls.at(-1)![1] as string;
  const mailCode = () => (mocks.mail.mock.calls.at(-1)![2] as string).match(/code is (\d{6})/)![1];
  const clearLimits = () => Limit.deleteMany({});
  try {
    await Promise.all(Object.values(mocks.models).map(model => model.init()));
    const signup = await startSignup(input);
    expect(signup).toMatchObject({ channel: "whatsapp", destination: "+•••• 6789" });
    expect(await User.countDocuments()).toBe(0);
    const pending = await Challenge.findById(signup.challengeId).select("+codeHash +password");
    expect(pending!.codeHash).toBe(hashOtp(signup.challengeId, whatsappCode()));
    expect(pending!.codeHash).not.toBe(whatsappCode());
    expect(await bcrypt.compare(input.password, pending!.password)).toBe(true);
    const results = await Promise.all([authenticateOtp({ challengeId: signup.challengeId, otp: whatsappCode() }), authenticateOtp({ challengeId: signup.challengeId, otp: whatsappCode() })]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await User.countDocuments()).toBe(1);
    let user = await User.findOne({ email: input.email });
    expect(user).toMatchObject({ isEmailVerified: false, verifiedPhoneNumber: input.phone });
    expect(await authenticateOtp({ challengeId: signup.challengeId, otp: whatsappCode() })).toBeNull();
    await expect(startSignup(input)).rejects.toMatchObject({ status: 409 });

    // Persisted preferences from the retired method cannot send another SMS.
    await User.collection.updateOne({ email: input.email }, { $set: { preferredOtpChannel: "sms" } });
    await clearLimits();
    await expect(startLogin({ ...input, channel: "sms" })).rejects.toMatchObject({ status: 400 });
    expect((await startLogin({ ...input, channel: "auto" })).channel).toBe("whatsapp");

    // Old database documents must be rejected even when their code is correct.
    for (const purpose of ["signup", "login", "recovery"]) {
      const id = randomUUID().replaceAll("-", "").repeat(2);
      await Challenge.create({ _id: id, purpose, channel: "whatsapp", email: input.email, destination: input.phone,
        codeHash: hashOtp(id, "123456"), ready: true, consumed: false, attempts: 0,
        sentAt: new Date(Date.now() - 61_000), expiresAt: new Date(Date.now() + 600_000), deleteAt: new Date(Date.now() + 86400_000) });
      await Challenge.db.collection<{ _id: string; channel: string }>(Challenge.collection.name).updateOne({ _id: id }, { $set: { channel: "sms" } });
      const deliveries = mocks.whatsapp.mock.calls.length;
      expect(await authenticateOtp({ challengeId: id, otp: "123456" })).toBeNull();
      await expect(resendOtp({ challengeId: id })).rejects.toMatchObject({ status: 400 });
      await expect(resetPasswordByPhone({ challengeId: id, otp: "123456", password: input.password, confirmPassword: input.password })).rejects.toMatchObject({ status: 400 });
      expect(mocks.whatsapp).toHaveBeenCalledTimes(deliveries);
      expect(await Challenge.findById(id)).toMatchObject({ attempts: 0, consumed: false });
    }

    // Unverified email must never recover an WhatsApp account.
    mocks.mail.mockClear();
    await sendPasswordReset(input.email, "https://vehigo.test");
    expect(mocks.mail).not.toHaveBeenCalled();
    await clearLimits();
    await expect(startLogin({ email: input.email, password: "wrong password" })).rejects.toMatchObject({ status: 401 });
    const login = await startLogin({ email: input.email, password: input.password });
    expect(login.channel).toBe("whatsapp");
    await expect(resendOtp({ challengeId: login.challengeId })).rejects.toMatchObject({ status: 429 });
    const oldCode = whatsappCode();
    await Challenge.updateOne({ _id: login.challengeId }, { $set: { sentAt: new Date(Date.now() - 61_000) } });
    await clearLimits();
    await resendOtp({ challengeId: login.challengeId });
    const newCode = whatsappCode();
    if (oldCode !== newCode) expect(await authenticateOtp({ challengeId: login.challengeId, otp: oldCode })).toBeNull();
    expect(await authenticateOtp({ challengeId: login.challengeId, otp: newCode })).toMatchObject({ email: input.email });

    // Profile edits cannot redirect authentication WhatsApp.
    await User.updateOne({ email: input.email }, { $set: { mobileNumber: "+4915123456000" } });
    await clearLimits();
    const blocked = await startLogin({ email: input.email, password: input.password, channel: "whatsapp" });
    expect(mocks.whatsapp.mock.calls.at(-1)![0]).toBe(input.phone);
    for (let i = 0; i < 5; i++) expect(await authenticateOtp({ challengeId: blocked.challengeId, otp: "000000" })).toBeNull();
    expect(await authenticateOtp({ challengeId: blocked.challengeId, otp: whatsappCode() })).toBeNull();
    await expect(resendOtp({ challengeId: blocked.challengeId })).rejects.toMatchObject({ status: 429 });

    // WhatsApp recovery works without trusting the account's unverified email.
    await clearLimits();
    const recovery = await startPhoneRecovery({ email: input.email, phone: input.phone });
    const recoveryCode = whatsappCode();
    expect(await authenticateOtp({ challengeId: recovery.challengeId, otp: recoveryCode })).toBeNull();
    const resets = await Promise.allSettled([1, 2].map(() => resetPasswordByPhone({ challengeId: recovery.challengeId, otp: recoveryCode, password: "recovered by whatsapp", confirmPassword: "recovered by whatsapp" })));
    expect(resets.filter(result => result.status === "fulfilled")).toHaveLength(1);
    user = await User.findOne({ email: input.email });
    expect(user!.isEmailVerified).toBe(false);
    expect(await bcrypt.compare("recovered by whatsapp", user!.password)).toBe(true);
    input.password = "recovered by whatsapp";
    await clearLimits();
    mocks.whatsapp.mockClear();
    const unknown = await startPhoneRecovery({ email: "missing@example.com", phone: input.phone });
    expect(unknown.channel).toBe("whatsapp");
    expect(mocks.whatsapp).not.toHaveBeenCalled();
    await expect(resetPasswordByPhone({ challengeId: unknown.challengeId, otp: "123456", password: input.password, confirmPassword: input.password })).rejects.toMatchObject({ status: 400 });

    // Email-code login proves mailbox ownership and enables recovery.
    await clearLimits();
    const emailLogin = await startLogin({ email: input.email, password: input.password, channel: "email" });
    expect(await authenticateOtp({ challengeId: emailLogin.challengeId, otp: mailCode() })).toBeTruthy();
    user = await User.findOne({ email: input.email });
    expect(user!.isEmailVerified).toBe(true);
    await sendPasswordReset(input.email, "https://vehigo.test");
    const resetHtml = mocks.mail.mock.calls.at(-1)![2] as string;
    const resetToken = new URLSearchParams(new URL(resetHtml.match(/href="([^"]+)"/)![1]).hash.slice(1)).get("token")!;
    await clearLimits();
    const beforeReset = await startLogin({ email: input.email, password: input.password, channel: "whatsapp" });
    const beforeResetCode = whatsappCode();
    expect(await resetPassword(resetToken, "new secure password")).toBe(true);
    expect(await authenticateOtp({ challengeId: beforeReset.challengeId, otp: beforeResetCode })).toBeNull();

    await clearLimits();
    const expired = await startLogin({ email: input.email, password: "new secure password", channel: "whatsapp" });
    await Challenge.updateOne({ _id: expired.challengeId }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect(await authenticateOtp({ challengeId: expired.challengeId, otp: whatsappCode() })).toBeNull();

    await clearLimits();
    const emailSignup = await startSignup({ ...input, email: "email@example.com", channel: "email" });
    expect(await authenticateOtp({ challengeId: emailSignup.challengeId, otp: mailCode() })).toMatchObject({ email: "email@example.com" });
    await User.collection.updateOne({ email: "email@example.com" }, { $set: { preferredOtpChannel: "sms" } });
    await clearLimits();
    expect((await startLogin({ email: "email@example.com", password: input.password, channel: "auto" })).channel).toBe("email");
    await expect(startLogin({ email: "email@example.com", password: input.password, channel: "whatsapp" })).rejects.toThrow("no verified phone");

    await clearLimits();
    mocks.whatsapp.mockRejectedValueOnce(new Error("provider-secret"));
    await expect(startSignup({ ...input, email: "failure@example.com" })).rejects.toMatchObject({ status: 503 });
    expect(await Challenge.countDocuments({ email: "failure@example.com" })).toBe(0);
    expect(await User.countDocuments({ email: "failure@example.com" })).toBe(0);

    await clearLimits();
    const waSignup = await startSignup({ ...input, channel: "whatsapp", email: "whatsapp@example.com" });
    expect(waSignup).toMatchObject({ channel: "whatsapp", destination: "+•••• 6789" });
    const waCode = () => mocks.whatsapp.mock.calls.at(-1)![1] as string;
    expect(await authenticateOtp({ challengeId: waSignup.challengeId, otp: waCode() })).toMatchObject({ email: "whatsapp@example.com" });
    expect(await User.findOne({ email: "whatsapp@example.com" })).toMatchObject({ verifiedPhoneNumber: input.phone, isEmailVerified: false, preferredOtpChannel: "whatsapp" });
    expect(await Challenge.findById(waSignup.challengeId)).toMatchObject({ messageId: "11111111-2222-3333-4444-555555555555" });
    await clearLimits();
    const waLogin = await startLogin({ email: "whatsapp@example.com", password: input.password });
    expect(waLogin.channel).toBe("whatsapp");
    await Challenge.updateOne({ _id: waLogin.challengeId }, { $set: { sentAt: new Date(Date.now() - 61_000) } });
    await clearLimits();
    expect((await resendOtp({ challengeId: waLogin.challengeId })).channel).toBe("whatsapp");
    expect(await authenticateOtp({ challengeId: waLogin.challengeId, otp: waCode() })).toBeTruthy();
    await clearLimits();
    const waRecovery = await startPhoneRecovery({ email: "whatsapp@example.com", phone: input.phone, channel: "whatsapp" });
    expect(waRecovery.channel).toBe("whatsapp");
    expect(await authenticateOtp({ challengeId: waRecovery.challengeId, otp: waCode() })).toBeNull();
    expect(await resetPasswordByPhone({ challengeId: waRecovery.challengeId, otp: waCode(), password: "whatsapp recovery", confirmPassword: "whatsapp recovery" })).toMatchObject({ message: expect.stringContaining("reset") });
    expect(await User.findOne({ email: "whatsapp@example.com" })).toMatchObject({ isEmailVerified: false });
    await expect(startLogin({ email: "email@example.com", password: input.password, channel: "whatsapp" })).rejects.toThrow("no verified phone");

    await clearLimits();
    // The selected role survives resends and becomes the authenticated role.
    const partnerSignup = await startSignup({ ...input, role: "partner", channel: "email", email: "partner@example.com" });
    expect(await User.findOne({ email: "partner@example.com" })).toBeNull();
    expect(await Challenge.findById(partnerSignup.challengeId)).toMatchObject({ role: "partner" });
    await Challenge.updateOne({ _id: partnerSignup.challengeId }, { $set: { sentAt: new Date(Date.now() - 61_000) } });
    await clearLimits();
    await resendOtp({ challengeId: partnerSignup.challengeId });
    expect(await authenticateOtp({ challengeId: partnerSignup.challengeId, otp: mailCode(), role: "admin" })).toMatchObject({ role: "partner" });
    expect(await User.findOne({ email: "partner@example.com" })).toMatchObject({ role: "partner", partnerOnboardingSteps: 0, partnerStatus: "pending" });
    await clearLimits();
    const partnerLogin = await startLogin({ email: "partner@example.com", password: input.password, role: "user" });
    expect(await authenticateOtp({ challengeId: partnerLogin.challengeId, otp: mailCode() })).toMatchObject({ role: "partner" });
    expect(await User.findOne({ email: "email@example.com" })).toMatchObject({ role: "user" });
    await clearLimits();
    const throttled = await Promise.allSettled(Array.from({ length: 8 }, () => limitOtp("parallel", 3)));
    expect(throttled.filter(result => result.status === "fulfilled")).toHaveLength(3);
    const cooldowns = await Promise.allSettled([limitOtp("cooldown:parallel", 1, 60_000), limitOtp("cooldown:parallel", 1, 60_000)]);
    expect(cooldowns.filter(result => result.status === "fulfilled")).toHaveLength(1);
  } finally {
    vi.unstubAllEnvs();
    for (const model of Object.values(mocks.models)) {
      expect(model.collection.name.startsWith(prefix)).toBe(true);
      await model.collection.drop();
    }
    await connection.close();
  }
}, 60_000);
