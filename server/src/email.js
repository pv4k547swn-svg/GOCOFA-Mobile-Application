import { config } from './config.js';

const resendEndpoint = 'https://api.resend.com/emails';

function isMailConfigured() {
  return Boolean(config.mail.resendApiKey);
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function createPasswordResetUrl(token) {
  const separator = config.mail.passwordResetUrl.includes('?') ? '&' : '?';
  return `${config.mail.passwordResetUrl}${separator}token=${encodeURIComponent(token)}`;
}

export async function sendPasswordResetEmail({ user, token }) {
  const resetUrl = createPasswordResetUrl(token);

  if (!isMailConfigured()) {
    if (config.nodeEnv === 'production') {
      console.error(
        `Password reset email to ${user.email} was not sent because RESEND_API_KEY is not configured.`,
      );
      return { delivered: false };
    }
    console.info(`Password reset link for ${user.email}: ${resetUrl}`);
    return { delivered: false, resetUrl };
  }

  const name = user.full_name || 'there';
  const response = await fetch(resendEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.mail.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.mail.from,
      to: [user.email],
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
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const payload = await response.json();
      detail =
        typeof payload?.message === 'string'
          ? payload.message
          : typeof payload?.error?.message === 'string'
            ? payload.error.message
            : '';
    } catch {
      // The response body was not JSON; fall back to the status code.
    }
    throw new Error(
      detail
        ? `Resend rejected the password reset email: ${detail}`
        : `Resend rejected the password reset email with status ${response.status}.`,
    );
  }

  return { delivered: true, resetUrl };
}
