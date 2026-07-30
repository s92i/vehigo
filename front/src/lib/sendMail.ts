import nodemailer from "nodemailer";

export async function sendMail(to: string, subject: string, html: string) {
  const smtpEmail = process.env.SMTP_EMAIL;
  const smtpPassword = process.env.SMTP_PASS;

  if (!smtpEmail || !smtpPassword) {
    throw new Error(
      "SMTP_EMAIL and SMTP_PASS must be configured to send verification emails.",
    );
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: smtpEmail,
      pass: smtpPassword,
    },
  });

  await transporter.sendMail({
    from: `Vehigo <${smtpEmail}>`,
    to,
    subject,
    html,
  });
}
