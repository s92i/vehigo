// @vitest-environment node
import { generateKeyPairSync, createVerify } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getWhatsappConfig, sendWhatsapp } from "@/lib/sendWhatsapp";
const messageId = "11111111-2222-3333-4444-555555555555";
beforeEach(() => {
  vi.stubEnv("VONAGE_API_KEY", "test-key");
  vi.stubEnv("VONAGE_API_SECRET", "test-secret");
  vi.stubEnv("VONAGE_WHATSAPP_MODE", "sandbox");
  vi.stubEnv("VONAGE_WHATSAPP_FROM", "14157386102");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message_uuid: messageId }, { status: 202 })));
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("uses the user's sandbox request shape with a generated OTP and normalized phone", async () => {
  expect(await sendWhatsapp("+213553578329", "123456")).toEqual({ messageId });
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe("https://messages-sandbox.nexmo.com/v1/messages");
  expect(init?.headers).toMatchObject({ Authorization: `Basic ${Buffer.from("test-key:test-secret").toString("base64")}` });
  expect(JSON.parse(init!.body as string)).toMatchObject({ from: "14157386102", to: "213553578329", channel: "whatsapp", message_type: "text", text: expect.stringContaining("123456") });
  expect(console.info).toHaveBeenCalledWith("Vonage accepted verification message", { channel: "whatsapp", messageId });
});
it("uses a signed application JWT and authentication template in production", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vi.stubEnv("VONAGE_WHATSAPP_MODE", "production");
  vi.stubEnv("VONAGE_APPLICATION_ID", "test-application");
  vi.stubEnv("VONAGE_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
  vi.stubEnv("VONAGE_WHATSAPP_TEMPLATE_NAME", "vehigo_otp");
  vi.stubEnv("VONAGE_WHATSAPP_TEMPLATE_LANGUAGE", "en_US");
  await sendWhatsapp("+213553578329", "987654");
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe("https://api.nexmo.com/v1/messages");
  const token = (init!.headers as Record<string, string>).Authorization.slice(7);
  const [header, payload, signature] = token.split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  expect(claims).toMatchObject({ application_id: "test-application", exp: expect.any(Number), iat: expect.any(Number), jti: expect.any(String) });
  expect(claims.exp - claims.iat).toBe(300);
  expect(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(publicKey, signature, "base64url")).toBe(true);
  const body = JSON.parse(init!.body as string);
  expect(body.message_type).toBe("custom");
  expect(body.custom.template).toMatchObject({ name: "vehigo_otp", language: { code: "en_US" }, components: [
    { type: "body", parameters: [{ type: "text", text: "987654" }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "987654" }] },
  ] });
});
it("does not silently use sandbox for an unconfigured production deployment", () => {
  vi.stubEnv("VONAGE_WHATSAPP_MODE", "");
  vi.stubEnv("VONAGE_WHATSAPP_TEMPLATE_NAME", "");
  expect(getWhatsappConfig).toThrow("approved");
  expect(fetch).not.toHaveBeenCalled();
});
it.each(["VONAGE_WHATSAPP_FROM", "VONAGE_API_KEY", "VONAGE_API_SECRET"])("fails closed with missing %s", key => {
  vi.stubEnv(key, "");
  expect(getWhatsappConfig).toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
it.each([401, 403, 429, 500])("provides safe actionable errors for provider rejection %s", async status => {
  vi.mocked(fetch).mockResolvedValue(Response.json({ detail: "private account data" }, { status }));
  await expect(sendWhatsapp("+213553578329", "123456")).rejects.toThrow("WhatsApp delivery failed");
  expect(console.error).toHaveBeenCalledWith("Vonage verification message failed", { channel: "whatsapp", status });
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private account data");
});
