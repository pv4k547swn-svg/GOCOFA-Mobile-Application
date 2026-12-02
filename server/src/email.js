import nodemailer from 'nodemailer';

import { config } from './config.js';

let transporter = null;

function isMailConfigured() {
  return Boolean(config.mail.host && config.mail.from);
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      auth: config.mail.user
        ? { user: config.mail.user, pass: config.mail.password }
        : undefined,
    });
  }
  return transporter;
}

export function createPasswordResetUrl(token) {
  const separator = config.mail.passwordResetUrl.includes('?') ? '&' : '?';
  return `${config.mail.passwordResetUrl}${separator}token=${encodeURIComponent(token)}`;
}

export async function sendPasswordResetEmail({ user, token }) {
  const resetUrl = createPasswordResetUrl(token);

  if (!isMailConfigured()) {
    console.info(`Password reset link for ${user.email}: ${resetUrl}`);
    return { delivered: false, resetUrl };
  }

  const name = user.full_name || 'there';
  await getTransporter().sendMail({
    from: config.mail.from,
    to: user.email,
    subject: 'Reset your Gocofa password',
    text: [
      `Hello ${name},`,
      '',
      'Use the link below to choose a new password for your Gocofa account.',
      'The link expires in 30 minutes and can only be used once.',
      '',
      resetUrl,
      '',
      "If you didn't request a password reset, you can ignore this email.",
    ].join('\n'),
    html: `
      <p>Hello ${escapeHtml(name)},</p>
      <p>Use the link below to choose a new password for your Gocofa account.
      The link expires in 30 minutes and can only be used once.</p>
      <p><a href="${escapeHtml(resetUrl)}">Reset my password</a></p>
      <p>If you didn't request a password reset, you can ignore this email.</p>
    `,
  });
  return { delivered: true, resetUrl };
}
