// @vitest-environment node
import bcrypt from "bcryptjs";
import type { NextAuthConfig } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ config: null as NextAuthConfig | null, connect: vi.fn(), find: vi.fn(), create: vi.fn(), cookie: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.cookie }) }));
vi.mock("next-auth", () => ({
  default: (config: NextAuthConfig) => { mocks.config = config; return {}; },
  customFetch: Symbol("customFetch"),
}));
vi.mock("next-auth/providers/credentials", () => ({ default: (config: unknown) => config }));
vi.mock("next-auth/providers/google", () => ({ default: (config: unknown) => config }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/lib/googleOAuthFetch", () => ({ googleOAuthFetch: vi.fn() }));
vi.mock("@/models/user.model", () => ({ default: { findOne: mocks.find, create: mocks.create } }));
import "@/auth";

const account = { _id: "user1", name: "Rider", email: "rider@example.com", role: "user", sessionVersion: 1, isEmailVerified: true };
const jwt = (token: object, user?: object) => {
  const callback = mocks.config!.callbacks!.jwt!;
  return callback({ token, user } as Parameters<typeof callback>[0]);
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockReturnValue({ select: () => ({ lean: async () => account }) });
});

describe("authentication after password reset", () => {
  it.each(["user", "partner", "admin"])("restricts new Google signup role preference %s to public roles", async (preference) => {
    mocks.find.mockResolvedValue(null);
    mocks.cookie.mockReturnValue({ value: preference });
    mocks.create.mockImplementation(async data => ({ ...data, _id: "new-user" }));
    const user = { email: account.email, name: "New member", role: "user" };
    const callback = mocks.config!.callbacks!.signIn!;
    expect(await callback({ user, account: { provider: "google" }, profile: { email_verified: true } } as Parameters<typeof callback>[0])).toBe(true);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ role: preference === "partner" ? "partner" : "user" }));
    expect(user.role).toBe(preference === "partner" ? "partner" : "user");
  });
  it("does not change an existing Google account role from signup preferences", async () => {
    mocks.find.mockResolvedValue(account);
    mocks.cookie.mockReturnValue({ value: "partner" });
    const user = { email: account.email, role: "user" };
    const callback = mocks.config!.callbacks!.signIn!;
    await callback({ user, account: { provider: "google" }, profile: { email_verified: true } } as Parameters<typeof callback>[0]);
    expect(user.role).toBe("user");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects a Google identity without a verified email claim", async () => {
    const callback = mocks.config!.callbacks!.signIn!;
    expect(await callback({ user: { email: account.email }, account: { provider: "google" }, profile: { email_verified: false } } as Parameters<typeof callback>[0])).toBe(false);
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("does not auto-link Google to a phone account with an unverified email", async () => {
    mocks.find.mockResolvedValue({ ...account, isEmailVerified: false, verifiedPhoneNumber: "+4915123456789" });
    const callback = mocks.config!.callbacks!.signIn!;
    expect(await callback({ user: { email: account.email }, account: { provider: "google" }, profile: { email_verified: true } } as Parameters<typeof callback>[0])).toBe(false);
  });
  it("rejects sessions issued before the password changed", async () => {
    expect(await jwt({ email: account.email, sessionVersion: 0 })).toBeNull();
  });
  it("rejects legacy sessions without a version after a reset", async () => {
    expect(await jwt({ email: account.email })).toBeNull();
  });
  it("preserves legacy sessions for accounts that have never reset", async () => {
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => ({ ...account, sessionVersion: undefined }) }) });
    expect(await jwt({ email: account.email })).toMatchObject({ id: "user1", email: account.email });
  });
  it("accepts a session issued after the reset", async () => {
    expect(await jwt({ email: account.email, sessionVersion: 1 })).toMatchObject({ id: "user1", sessionVersion: 1 });
  });
  it("records the account version when signing in", async () => {
    expect(await jwt({}, { ...account, id: "user1" })).toMatchObject({ id: "user1", sessionVersion: 1 });
  });
  it("does not accept a session for a deleted account", async () => {
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => null }) });
    expect(await jwt({ email: account.email, sessionVersion: 1 })).toBeNull();
  });
  it("requires OTP even after a password reset", async () => {
    mocks.find.mockResolvedValue({ ...account, password: await bcrypt.hash("new password", 10) });
    const credentials = mocks.config!.providers[0] as unknown as { authorize: (credentials: object) => Promise<unknown> };
    expect(await credentials.authorize({ email: account.email, password: "old password" })).toBeNull();
    expect(await credentials.authorize({ email: " RIDER@Example.com ", password: "new password" })).toBeNull();
  });

  it("continues using the same account for Google sign-in after a password is added", async () => {
    const password = await bcrypt.hash("new password", 10);
    const stored = { ...account, password };
    mocks.find.mockResolvedValue(stored);
    const user = { id: "google-provider-id", email: account.email, role: "user" };
    const callback = mocks.config!.callbacks!.signIn!;
    expect(await callback({ user, account: { provider: "google" }, profile: { email_verified: true } } as Parameters<typeof callback>[0])).toBe(true);
    expect(user.id).toBe("user1");
    expect(stored.password).toBe(password);
  });
});
