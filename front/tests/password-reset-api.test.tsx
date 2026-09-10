// @vitest-environment node
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as requestReset } from "@/app/api/auth/forgot-password/route";
import { POST as submitReset } from "@/app/api/auth/reset-password/route";
import { getResetOrigin, hashResetToken, sendPasswordReset } from "@/features/auth/server/password-reset";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(), claim: vi.fn(), select: vi.fn(), update: vi.fn(), exists: vi.fn(), mail: vi.fn(), mailConfig: vi.fn(),
  tasks: [] as Array<() => Promise<void>>,
}));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { mocks.tasks.push(task); } }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/lib/sendMail", () => ({ sendMail: mocks.mail }));
// Recovery tests do not need SMTP credentials or a real mail configuration.
vi.mock("@/lib/mail-config", () => ({ getMailConfig: mocks.mailConfig }));
vi.mock("@/models/user.model", () => ({ default: { findOneAndUpdate: mocks.claim, updateOne: mocks.update, exists: mocks.exists } }));

const request = (body: unknown) => new Request("https://attacker.example/api/auth/reset-password", { method: "POST", body: JSON.stringify(body) });
const valid = { token: "a".repeat(64), password: "new password", confirmPassword: "new password" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.tasks.length = 0;
  vi.stubEnv("AUTH_URL", "https://vehigo.example");
  mocks.claim.mockReturnValue({ select: mocks.select });
  mocks.select.mockResolvedValue({ _id: "user1", email: "rider@example.com" });
  mocks.update.mockResolvedValue({ modifiedCount: 1 });
  mocks.exists.mockResolvedValue({ _id: "user1" });
  mocks.mail.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("requesting password reset", () => {
  it.each([null, [], {}, { email: { $ne: null } }, { email: "bad" }, { email: "a@b" }, { email: "a b@c.com" }, { email: "a".repeat(255) + "@b.com" }])("rejects invalid email input: %j", async body => {
    expect((await requestReset(request(body))).status).toBe(400);
    expect(mocks.tasks).toHaveLength(0);
  });

  it("rejects malformed JSON", async () => {
    expect((await requestReset(new Request("https://vehigo.example", { method: "POST", body: "{" }))).status).toBe(400);
  });

  it("normalizes email, returns before account lookup, and sends a trusted expiring link", async () => {
    const before = Date.now();
    const response = await requestReset(request({ email: "  RIDER@Example.com " }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.connect).not.toHaveBeenCalled();
    await mocks.tasks[0]();
    const [filter, update] = mocks.claim.mock.calls[0];
    expect(filter).toMatchObject({ email: "rider@example.com" });
    expect(Object.keys(filter).sort()).toEqual(["$and", "$or", "email"]);
    expect(filter.$or[1].passwordResetRequestedAt.$lte.getTime()).toBeGreaterThanOrEqual(before - 60_000);
    expect(update.$set.passwordResetExpiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * 60_000);
    expect(update.$set.passwordResetExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60_000);
    const html = mocks.mail.mock.calls[0][2] as string;
    const link = new URL(html.match(/href="([^"]+)"/)![1]);
    expect(link.origin).toBe("https://vehigo.example");
    expect(link.pathname).toBe("/reset-password");
    expect(link.search).toBe("");
    const token = new URLSearchParams(link.hash.slice(1)).get("token")!;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(update.$set.passwordResetTokenHash).toBe(hashResetToken(token));
    expect(JSON.stringify(update)).not.toContain(token);
    expect(JSON.stringify(await response.json())).not.toContain(token);
  });

  it("returns the same response for missing and throttled accounts without mailing them", async () => {
    const existing = await requestReset(request({ email: "rider@example.com" }));
    await mocks.tasks[0]();
    mocks.select.mockResolvedValue(null);
    const missing = await requestReset(request({ email: "missing@example.com" }));
    await mocks.tasks[1]();
    expect(await missing.json()).toEqual(await existing.json());
    expect(mocks.mail).toHaveBeenCalledTimes(1);
  });

  it("replaces the previous token on an eligible resend", async () => {
    await sendPasswordReset("rider@example.com", "https://vehigo.example");
    await sendPasswordReset("rider@example.com", "https://vehigo.example");
    expect(mocks.claim.mock.calls[0][1].$set.passwordResetTokenHash).not.toBe(mocks.claim.mock.calls[1][1].$set.passwordResetTokenHash);
  });

  it("cleans up only the failed delivery's token so the user can retry", async () => {
    mocks.mail.mockRejectedValue(new Error("SMTP secret"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await requestReset(request({ email: "rider@example.com" }));
    await mocks.tasks[0]();
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      { _id: "user1", passwordResetTokenHash: mocks.claim.mock.calls[0][1].$set.passwordResetTokenHash },
      { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1, passwordResetRequestedAt: 1 } },
    );
    expect(log).toHaveBeenCalledWith("Password reset request could not be delivered.");
  });

  it("handles a background database failure without disclosing account information", async () => {
    mocks.connect.mockRejectedValue(new Error("database details"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await requestReset(request({ email: "rider@example.com" }))).status).toBe(200);
    await expect(mocks.tasks[0]()).resolves.toBeUndefined();
    expect(mocks.mail).not.toHaveBeenCalled();
  });

  it("reports unavailable mail configuration for every account", async () => {
    mocks.mailConfig.mockImplementation(() => { throw new Error("Mail is not configured."); });
    expect((await requestReset(request({ email: "rider@example.com" }))).status).toBe(503);
    expect(mocks.tasks).toHaveLength(0);
  });

  it.each(["", "http://vehigo.example", "javascript:alert(1)", "https://user:pass@vehigo.example"])("rejects unsafe production origins: %s", origin => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_URL", origin);
    vi.stubEnv("NEXTAUTH_URL", "");
    expect(() => getResetOrigin()).toThrow();
  });
});

describe("resetting a password", () => {
  it.each([null, {}, { ...valid, token: { $ne: null } }, { ...valid, token: "bad" }, { ...valid, password: "short" }, { ...valid, password: "x".repeat(73) }, { ...valid, password: "🔐".repeat(19) }, { ...valid, confirmPassword: "different" }, { ...valid, confirmPassword: undefined }])("rejects invalid submissions before touching the database: %j", async body => {
    expect((await submitReset(request(body))).status).toBe(400);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("hashes the new password, consumes the token, and revokes existing sessions atomically", async () => {
    const response = await submitReset(request(valid));
    expect(response.status).toBe(200);
    const [filter, update] = mocks.update.mock.calls[0];
    expect(filter.passwordResetTokenHash).toBe(hashResetToken(valid.token));
    expect(filter.passwordResetExpiresAt.$gt).toBeInstanceOf(Date);
    expect(Object.keys(filter).sort()).toEqual(["$and", "passwordResetExpiresAt", "passwordResetTokenHash"]);
    expect(await bcrypt.compare(valid.password, update.$set.password)).toBe(true);
    expect(await bcrypt.compare("old password", update.$set.password)).toBe(false);
    expect(update.$inc).toEqual({ sessionVersion: 1 });
    expect(update.$set.isEmailVerified).toBe(true);
    expect(update.$unset).toMatchObject({ passwordResetTokenHash: 1, passwordResetExpiresAt: 1 });
  });

  it("preserves email recovery while excluding phone accounts with unverified email", async () => {
    await sendPasswordReset("rider@example.com", "https://vehigo.example");
    const [requestFilter, requestUpdate] = mocks.claim.mock.calls[0];
    expect(Object.keys(requestFilter).sort()).toEqual(["$and", "$or", "email"]);
    expect(requestFilter.$and).toEqual([{ $or: [{ verifiedPhoneNumber: null }, { isEmailVerified: true }] }]);
    expect(requestUpdate.$set.isEmailVerified).toBeUndefined();
    expect(requestUpdate.$set.password).toBeUndefined();
    expect(mocks.mail).toHaveBeenCalledOnce();

    const response = await submitReset(request(valid));
    expect(response.status).toBe(200);
    const [consumeFilter, consumeUpdate] = mocks.update.mock.calls[0];
    expect(Object.keys(consumeFilter).sort()).toEqual(["$and", "passwordResetExpiresAt", "passwordResetTokenHash"]);
    expect(consumeUpdate.$set.isEmailVerified).toBe(true);
    expect(await bcrypt.compare(valid.password, consumeUpdate.$set.password)).toBe(true);
    expect(consumeUpdate.$unset).toMatchObject({ otp: 1, otpExpiresAt: 1 });
  });

  it("rejects expired, consumed or unknown tokens without changing the password", async () => {
    mocks.exists.mockResolvedValue(null);
    expect((await submitReset(request(valid))).status).toBe(400);
    expect(mocks.exists.mock.calls[0][0].passwordResetExpiresAt.$gt).toBeInstanceOf(Date);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("only reports success once when simultaneous submissions race to consume a token", async () => {
    mocks.update.mockResolvedValueOnce({ modifiedCount: 1 }).mockResolvedValueOnce({ modifiedCount: 0 });
    const responses = await Promise.all([submitReset(request(valid)), submitReset(request(valid))]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 400]);
    for (const [filter] of mocks.update.mock.calls) {
      expect(filter.passwordResetTokenHash).toBe(hashResetToken(valid.token));
      expect(filter.passwordResetExpiresAt.$gt).toBeInstanceOf(Date);
    }
  });

  it("returns a retryable error without exposing internal failures", async () => {
    mocks.connect.mockRejectedValue(new Error("secret database address"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await submitReset(request(valid));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
  });
});
