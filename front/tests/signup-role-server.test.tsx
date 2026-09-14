// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createChallenge: vi.fn(), readChallenge: vi.fn(), createUser: vi.fn(), mail: vi.fn(), whatsapp: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/mail-config", () => ({ getMailConfig: vi.fn() }));
vi.mock("@/lib/sendMail", () => ({ sendMail: mocks.mail }));
vi.mock("@/lib/sendWhatsapp", () => ({ getWhatsappConfig: vi.fn(), sendWhatsapp: mocks.whatsapp }));
vi.mock("@/models/user.model", () => ({ default: { exists: async () => false, create: mocks.createUser } }));
vi.mock("@/models/auth-challenge.model", () => ({
  AuthChallenge: { create: mocks.createChallenge, updateOne: vi.fn(), findOneAndUpdate: () => ({ select: mocks.readChallenge }) },
  AuthRateLimit: { findOneAndUpdate: async () => ({ count: 1 }) },
}));
import { authenticateOtp, startSignup } from "@/features/auth/server/otp";

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("AUTH_SECRET", "signup-role-test-secret"); });

it.each(["user", "partner"] as const)("persists and authenticates a %s signup through the challenge schema", async role => {
  const actual = await vi.importActual<typeof import("@/models/auth-challenge.model")>("@/models/auth-challenge.model");
  mocks.createChallenge.mockImplementation(async data => {
    const document = new actual.AuthChallenge(data);
    await document.validate();
    return document.toObject();
  });
  mocks.createUser.mockImplementation(async data => ({ ...data, _id: "new-account" }));
  const challenge = await startSignup({ role, name: "New member", email: "member@example.com", password: "secure password", channel: "email" });
  const stored = await mocks.createChallenge.mock.results[0].value;
  expect(stored.role).toBe(role);
  expect(mocks.createUser).not.toHaveBeenCalled();
  const otp = (mocks.mail.mock.calls[0][2] as string).match(/code is (\d{6})/)![1];
  mocks.readChallenge.mockResolvedValue(stored);
  expect(await authenticateOtp({ challengeId: challenge.challengeId, otp, role: "admin" })).toMatchObject({ role });
  expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({ role, isEmailVerified: true }));
}, 20_000);
