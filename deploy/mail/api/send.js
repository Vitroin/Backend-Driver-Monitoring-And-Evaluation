import { createHash, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';

const { MAILER_USERNAME, MAILER_PASSWORD, MAIL_RELAY_TOKEN } = process.env;
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: MAILER_USERNAME, pass: MAILER_PASSWORD },
});

const digest = (value) => createHash('sha256').update(value).digest();
const isText = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;

/** Sends one email for the API, whose own host blocks SMTP. Only the API knows the token. */
export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).end();
  const token = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
  if (!MAIL_RELAY_TOKEN || !timingSafeEqual(digest(token), digest(MAIL_RELAY_TOKEN))) return response.status(401).end();

  // Only these fields: nodemailer would also read files or addresses from others
  const { to, subject, text, html } = request.body ?? {};
  const isAddress = isText(to, 254) && /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to);
  if (!isAddress || !isText(subject, 200) || !isText(text, 20_000) || !isText(html, 50_000)) {
    return response.status(400).end();
  }
  try {
    await transporter.sendMail({ from: { name: 'Sahi', address: MAILER_USERNAME }, to, subject, text, html });
    return response.status(204).end();
  } catch (error) {
    console.error('Gmail refused the email', error.code, error.responseCode);
    return response.status(502).end();
  }
}
