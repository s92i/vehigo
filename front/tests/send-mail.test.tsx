// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMailConfig } from "@/lib/mail-config";
import { sendMail } from "@/lib/sendMail";

const mocks = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn(), close: vi.fn(), lookup: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.create } }));
vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));

// Ephemeral test data, generated locally for each run. No SMTP account or key
// is stored in this file, and the mocked transport never opens a connection.
const testCredentials = {
  login: `${randomUUID()}@example.invalid`,
  legacyKey: randomUUID(),
  smtpKey: randomUUID(),
  fallbackKey: randomUUID(),
  unusedKey: randomUUID(),
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BREVO_SMTP_HOST", "smtp-relay.brevo.com");
  vi.stubEnv("BREVO_SMTP_PORT", "587");
  vi.stubEnv("BREVO_SMTP_LOGIN", testCredentials.login);
  vi.stubEnv("BREVO_SMTP_KEY", "");
  vi.stubEnv("BREVO_API_KEY", testCredentials.legacyKey);
  vi.stubEnv("SMTP_PASS", testCredentials.unusedKey);
  vi.stubEnv("SMTP_EMAIL", "sender@example.com");
  mocks.create.mockReturnValue({ sendMail: mocks.send, close: mocks.close });
  mocks.lookup.mockResolvedValue({ address: "192.0.2.1", family: 4 });
  mocks.send.mockResolvedValue({ accepted: ["rider@example.com"], rejected: [] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("Brevo email delivery", () => {
  it("uses existing Brevo environment keys and keeps sender separate from SMTP login", async () => {
    const html = '<a href="https://vehigo.example/reset-password#token=test">Reset password</a>';
    await sendMail("rider@example.com", "Reset your Vehigo password", html);
    expect(mocks.create).toHaveBeenCalledWith({
      host: "192.0.2.1", port: 587, secure: false, requireTLS: true,
      tls: { servername: "smtp-relay.brevo.com" },
      auth: { user: testCredentials.login, pass: testCredentials.legacyKey },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    });
    expect(mocks.lookup).toHaveBeenCalledWith("smtp-relay.brevo.com");
    expect(mocks.send).toHaveBeenCalledWith({
      from: { name: "Vehigo", address: "sender@example.com" },
      to: "rider@example.com", subject: "Reset your Vehigo password", html,
    });
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("uses the same delivery path for signup verification", async () => {
    await sendMail("rider@example.com", "Your OTP for email verification", "<h2>123456</h2>");
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ subject: "Your OTP for email verification", html: "<h2>123456</h2>" }));
  });

  it("prefers an explicitly named SMTP key over the legacy variable", () => {
    vi.stubEnv("BREVO_SMTP_KEY", testCredentials.smtpKey);
    expect(getMailConfig().transport.auth.pass).toBe(testCredentials.smtpKey);
  });

  it("supports SMTP_PASS as a fallback when configured with a Brevo SMTP key", () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("SMTP_PASS", testCredentials.fallbackKey);
    expect(getMailConfig().transport.auth.pass).toBe(testCredentials.fallbackKey);
  });

  it.each([["465", true, false], ["587", false, true], ["2525", false, true]])("uses the correct TLS mode on port %s", (port, secure, requireTLS) => {
    vi.stubEnv("BREVO_SMTP_PORT", port);
    expect(getMailConfig().transport).toMatchObject({ port: Number(port), secure, requireTLS });
  });

  it("defaults the relay host and port", () => {
    vi.stubEnv("BREVO_SMTP_HOST", "");
    vi.stubEnv("BREVO_SMTP_PORT", "");
    expect(getMailConfig().transport).toMatchObject({ host: "smtp-relay.brevo.com", port: 587 });
  });

  it.each([
    ["BREVO_SMTP_LOGIN", ""], ["SMTP_EMAIL", ""],
    ["SMTP_EMAIL", "account@smtp-brevo.com"], ["SMTP_EMAIL", "bad\r\naddress@example.com"],
    ["BREVO_SMTP_HOST", "smtp.gmail.com"], ["BREVO_SMTP_PORT", "invalid"],
    ["BREVO_SMTP_PORT", "0"], ["BREVO_SMTP_PORT", "587.5"],
    ["BREVO_API_KEY", `xkeysib-${randomUUID()}`],
  ])("rejects invalid %s configuration without connecting", async (key, value) => {
    vi.stubEnv(key, value);
    await expect(sendMail("rider@example.com", "Test", "Test")).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects missing credentials before connecting", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("SMTP_PASS", "");
    await expect(sendMail("rider@example.com", "Test", "Test")).rejects.toThrow("Configure BREVO_SMTP_LOGIN");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("logs useful authentication diagnostics without revealing credentials or recipients", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.send.mockRejectedValue(Object.assign(new Error("secret-password recipient@example.com"), { code: "EAUTH", responseCode: 535 }));
    await expect(sendMail("rider@example.com", "Test", "secret-token")).rejects.toThrow("Email delivery failed (EAUTH)");
    expect(log).toHaveBeenCalledWith("Brevo email delivery failed.", { code: "EAUTH", status: 535 });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|recipient@example/);
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("treats a rejected recipient as a delivery failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.send.mockResolvedValue({ accepted: [], rejected: ["rider@example.com"] });
    await expect(sendMail("rider@example.com", "Test", "Test")).rejects.toThrow("Email delivery failed (EDELIVERY)");
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("reports DNS failures without trying to connect or leaking internal details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.lookup.mockRejectedValue(Object.assign(new Error("internal DNS details"), { code: "ENOTFOUND" }));
    await expect(sendMail("rider@example.com", "Test", "Test")).rejects.toThrow("ENOTFOUND");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("internal DNS details");
  });
});
