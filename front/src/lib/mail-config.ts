/** Shared by mail delivery and the reset endpoint's configuration preflight. */
export function getMailConfig() {
  const host = process.env.BREVO_SMTP_HOST?.trim() || "smtp-relay.brevo.com";
  const port = Number(process.env.BREVO_SMTP_PORT?.trim() || "587");
  const user = process.env.BREVO_SMTP_LOGIN?.trim();
  // Keep compatibility with the existing environment, which stores an SMTP
  // key under BREVO_API_KEY. Actual REST API keys cannot authenticate SMTP.
  const pass = (process.env.BREVO_SMTP_KEY || process.env.BREVO_API_KEY || process.env.SMTP_PASS)?.trim();
  const sender = process.env.SMTP_EMAIL?.trim();

  if (!user || !pass || !sender) {
    throw new Error("Configure BREVO_SMTP_LOGIN, BREVO_SMTP_KEY and SMTP_EMAIL for Brevo email delivery.");
  }
  if (pass.startsWith("xkeysib-")) {
    throw new Error("Brevo SMTP requires an SMTP key, not a REST API key.");
  }
  if (host !== "smtp-relay.brevo.com") {
    throw new Error("BREVO_SMTP_HOST must be smtp-relay.brevo.com.");
  }
  if (![587, 465, 2525].includes(port)) {
    throw new Error("BREVO_SMTP_PORT must be 587, 465 or 2525.");
  }
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender) || sender.toLowerCase().endsWith("@smtp-brevo.com")) {
    throw new Error("SMTP_EMAIL must be a sender email verified in Brevo, not the SMTP login.");
  }

  return {
    transport: {
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    },
    from: { name: "Vehigo", address: sender },
  };
}
