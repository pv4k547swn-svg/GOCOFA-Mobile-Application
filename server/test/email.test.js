import assert from 'node:assert/strict';
import test from 'node:test';

process.env.RESEND_API_KEY = 're_test_key';
process.env.RESEND_FROM = 'Gocofa <no-reply@connectsierraleone.com>';

const { sendPasswordResetEmail } = await import('../src/email.js');

test('password reset emails are sent through the Resend API', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ id: 'email_123' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const result = await sendPasswordResetEmail({
      user: { email: 'ada@example.com', full_name: 'Ada Lovelace' },
      token: 'a'.repeat(64),
    });
    assert.equal(result.delivered, true);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(captured.url, 'https://api.resend.com/emails');
  assert.equal(captured.options.headers.Authorization, 'Bearer re_test_key');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.from, 'Gocofa <no-reply@connectsierraleone.com>');
  assert.deepEqual(body.to, ['ada@example.com']);
  assert.equal(body.subject, 'Reset your Gocofa password');
  assert.match(body.text, /gocofa:\/\/reset-password\?token=a{64}/);
  assert.match(body.html, /Ada Lovelace/);
});

test('Resend delivery errors are surfaced to the caller', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ message: 'The connectsierraleone.com domain is not verified.' }),
    { status: 403, headers: { 'Content-Type': 'application/json' } },
  );

  try {
    await assert.rejects(
      sendPasswordResetEmail({
        user: { email: 'ada@example.com', full_name: 'Ada Lovelace' },
        token: 'b'.repeat(64),
      }),
      /domain is not verified/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
