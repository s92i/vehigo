import nodemailer from "nodemailer";
import { lookup } from "node:dns/promises";
import { getMailConfig } from "./mail-config";

export async function sendMail(to: string, subject: string, html: string) {
  const { transport, from } = getMailConfig();
  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    // Use the OS resolver (including local/VPN DNS configuration). Nodemailer's
    // direct DNS queries can time out on networks where OS resolution works.
    // Preserve the hostname for SNI and certificate verification after lookup.
    const { address } = await lookup(transport.host);
    transporter = nodemailer.createTransport({
      ...transport,
      host: address,
      tls: { servername: transport.host },
    });
    const result = await transporter.sendMail({ from, to, subject, html });
    if (!result.accepted.length || result.rejected.length) {
      throw new Error("Recipient was not accepted by Brevo.");
    }
  } catch (error) {
    // SMTP responses may contain recipient addresses. Log only known error
    // codes and numeric status, never credentials or message contents.
    const failure = error as { code?: unknown; responseCode?: unknown } | null;
    const code = typeof failure?.code === "string" &&
      ["EAUTH", "ECONNECTION", "ETIMEDOUT", "EDNS", "ENOTFOUND", "EAI_AGAIN", "ESOCKET", "ETLS", "EENVELOPE", "EMESSAGE"].includes(failure.code)
      ? failure.code : "EDELIVERY";
    const status = typeof failure?.responseCode === "number" && Number.isInteger(failure.responseCode)
      && failure.responseCode >= 400 && failure.responseCode <= 599 ? failure.responseCode : undefined;
    console.error("Brevo email delivery failed.", { code, status });
    throw new Error(`Email delivery failed (${code}). Check the Brevo SMTP credentials, verified sender and transactional email status.`);
  } finally {
    transporter?.close();
  }
}
