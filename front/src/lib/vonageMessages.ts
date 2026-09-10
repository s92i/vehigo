import { randomUUID, createSign } from "node:crypto";

export type PhoneChannel = "whatsapp";
export class MessageDeliveryError extends Error {
  constructor(public channel: PhoneChannel, public status?: number) {
    const label = "WhatsApp";
    super(`${label} delivery failed. ${status === 401 || status === 403
      ? "The messaging provider could not authorize this request. Please choose another method."
      : status === 429 ? "The messaging provider is busy or its sending limit was reached. Please try later."
      : "Please try again or choose another method."}`);
  }
}

export function vonageBasicAuth() {
  const key = process.env.VONAGE_API_KEY?.trim();
  const secret = process.env.VONAGE_API_SECRET?.trim();
  if (!key || !secret) throw new Error("Configure VONAGE_API_KEY and VONAGE_API_SECRET.");
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

export function vonageApplicationAuth() {
  const applicationId = process.env.VONAGE_APPLICATION_ID?.trim();
  const privateKey = process.env.VONAGE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!applicationId || !privateKey) throw new Error("Production WhatsApp requires VONAGE_APPLICATION_ID and VONAGE_PRIVATE_KEY.");
  const now = Math.floor(Date.now() / 1000);
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ application_id: applicationId, iat: now, exp: now + 300, jti: randomUUID() })}`;
  return `Bearer ${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url")}`;
}

export function validatePhoneOtp(to: string, code: string) {
  if (!/^\+[1-9]\d{7,14}$/.test(to) || !/^\d{6}$/.test(code)) throw new Error("Invalid message destination or code.");
}

// Only call fixed Vonage HTTPS endpoints. Never forward secrets to a configured
// arbitrary URL or log a provider response body (it can contain personal data).
export async function sendVonageMessage(channel: PhoneChannel, endpoint: string, authorization: string, body: object) {
  let status: number | undefined;
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15_000), cache: "no-store", redirect: "error",
    });
    status = response.status;
    if (status !== 202) throw new MessageDeliveryError(channel, status);
    const result = await response.json();
    if (typeof result.message_uuid !== "string" || !/^[a-f0-9-]{36}$/i.test(result.message_uuid)) throw new MessageDeliveryError(channel, status);
    // The UUID can be correlated with delivery logs without exposing the OTP.
    console.info("Vonage accepted verification message", { channel, messageId: result.message_uuid });
    return { messageId: result.message_uuid as string };
  } catch {
    console.error("Vonage verification message failed", { channel, status });
    throw new MessageDeliveryError(channel, status);
  }
}
