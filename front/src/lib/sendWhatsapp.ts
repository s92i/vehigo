import { sendVonageMessage, validatePhoneOtp, vonageApplicationAuth, vonageBasicAuth } from "./vonageMessages";

export function getWhatsappConfig() {
  const mode = process.env.VONAGE_WHATSAPP_MODE?.trim() || "production";
  if (mode !== "sandbox" && mode !== "production") throw new Error("VONAGE_WHATSAPP_MODE must be sandbox or production.");
  const sender = process.env.VONAGE_WHATSAPP_FROM?.trim().replace(/^\+/, "");
  if (!sender || !/^[1-9]\d{7,14}$/.test(sender)) throw new Error("Configure VONAGE_WHATSAPP_FROM with your Vonage WhatsApp sender.");
  if (mode === "sandbox") {
    return { mode, sender, authorization: vonageBasicAuth(), endpoint: "https://messages-sandbox.nexmo.com/v1/messages" };
  }
  const template = process.env.VONAGE_WHATSAPP_TEMPLATE_NAME?.trim();
  const language = process.env.VONAGE_WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en";
  if (!template || !/^[a-z0-9_]+$/.test(template) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)) throw new Error("Configure an approved WhatsApp authentication template and language.");
  return { mode, sender, authorization: vonageApplicationAuth(), endpoint: "https://api.nexmo.com/v1/messages", template, language };
}

export async function sendWhatsapp(to: string, code: string) {
  validatePhoneOtp(to, code);
  const config = getWhatsappConfig();
  const base = { from: config.sender, to: to.slice(1), channel: "whatsapp" };
  const message = config.mode === "sandbox"
    ? { ...base, message_type: "text", text: `Your Vehigo verification code is ${code}. It expires in 10 minutes. Do not share this code.` }
    : { ...base, message_type: "custom", custom: { type: "template", template: {
      name: config.template, language: { policy: "deterministic", code: config.language },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    } } };
  return sendVonageMessage("whatsapp", config.endpoint, config.authorization, message);
}
