import * as nodemailer from 'nodemailer';

const RELAY_TIMEOUT_MS = 20_000;

/** Throws when the email could not be sent, so the queue tries again. */
export async function sendMail(mailOptions: nodemailer.SendMailOptions) {
  const { MAIL_RELAY_URL, MAIL_RELAY_TOKEN, MAILER_USERNAME, MAILER_PASSWORD } = process.env;
  if (MAIL_RELAY_URL) {
    // For hosts that block SMTP: deploy/mail sends it for us
    const { to, subject, text, html } = mailOptions;
    const response = await fetch(MAIL_RELAY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MAIL_RELAY_TOKEN}` },
      body: JSON.stringify({ to, subject, text, html }),
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The mail relay answered ${response.status}`);
    return;
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: MAILER_USERNAME, pass: MAILER_PASSWORD },
  });
  await transporter.sendMail(mailOptions);
}
