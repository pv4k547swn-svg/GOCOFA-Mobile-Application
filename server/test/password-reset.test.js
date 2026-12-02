import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

const { createApp } = await import('../src/app.js');

function createMemoryPool(passwordHash) {
  const users = [{
    id: randomUUID(),
    full_name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: null,
    password_hash: passwordHash,
    role_name: 'user',
    profile_photo_secure_url: null,
    profile_photo_public_id: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }];
  const resetTokens = [];

  return {
    users,
    resetTokens,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rowCount: 1, rows: [{ id: randomUUID() }] };
      }

      if (sql.startsWith('SELECT id, full_name, email')) {
        const column = sql.includes('email = $1') ? 'email' : 'phone';
        const user = users.find((candidate) => candidate[column] === values[0]);
        return { rows: user ? [{ id: user.id, full_name: user.full_name, email: user.email }] : [] };
      }

      if (sql.includes('INSERT INTO password_reset_tokens')) {
        const [userId, tokenHash] = values;
        for (let index = resetTokens.length - 1; index >= 0; index -= 1) {
          if (resetTokens[index].user_id === userId) resetTokens.splice(index, 1);
        }
        resetTokens.push({
          user_id: userId,
          token_hash: tokenHash,
          expires_at: new Date(Date.now() + 30 * 60 * 1000),
          used_at: null,
        });
        return { rowCount: 1, rows: [] };
      }

      if (sql.startsWith('SELECT tokens.user_id')) {
        const token = resetTokens.find((candidate) =>
          candidate.token_hash === values[0] &&
          candidate.used_at === null &&
          candidate.expires_at > new Date(),
        );
        if (!token) return { rows: [] };
        const user = users.find((candidate) => candidate.id === token.user_id);
        return {
          rows: [{ user_id: token.user_id, password_hash: user.password_hash }],
        };
      }

      if (sql.startsWith('UPDATE password_reset_tokens') && sql.includes('RETURNING user_id')) {
        const token = resetTokens.find((candidate) =>
          candidate.token_hash === values[0] &&
          candidate.used_at === null &&
          candidate.expires_at > new Date(),
        );
        if (!token) return { rowCount: 0, rows: [] };
        token.used_at = new Date();
        return { rowCount: 1, rows: [{ user_id: token.user_id }] };
      }

      if (sql.startsWith('UPDATE password_reset_tokens')) {
        for (const token of resetTokens) {
          if (token.user_id === values[0] && token.used_at === null) {
            token.used_at = new Date();
          }
        }
        return { rowCount: 1, rows: [] };
      }

      if (sql.startsWith('UPDATE users SET password_hash')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        if (user) user.password_hash = values[1];
        return { rowCount: user ? 1 : 0, rows: [] };
      }

      if (sql.includes('password_hash') && sql.includes('WHERE users.')) {
        const column = sql.includes('email = $1') ? 'email' : 'phone';
        const user = users.find((candidate) => candidate[column] === values[0]);
        return { rows: user ? [user] : [] };
      }

      throw new Error(`Unexpected query in password reset test: ${sql}`);
    },
  };
}

test('password reset requests are generic, single-use, and update the login password', async (context) => {
  const pool = createMemoryPool(await bcrypt.hash('correct horse battery', 4));
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const unknownResponse = await fetch(`${baseUrl}/api/auth/password/forgot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com' }),
  });
  assert.equal(unknownResponse.status, 200);
  const unknownMessage = (await unknownResponse.json()).message;

  const logs = [];
  const originalInfo = console.info;
  console.info = (...args) => logs.push(args.join(' '));
  let forgotResponse;
  try {
    forgotResponse = await fetch(`${baseUrl}/api/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ada@example.com' }),
    });
  } finally {
    console.info = originalInfo;
  }

  assert.equal(forgotResponse.status, 200);
  assert.equal((await forgotResponse.json()).message, unknownMessage);
  assert.equal(pool.resetTokens.length, 1);
  assert.match(pool.resetTokens[0].token_hash, /^[0-9a-f]{64}$/);

  const resetLink = logs.join('\n').match(/gocofa:\/\/reset-password\?token=([0-9a-f]{64})/);
  assert.ok(resetLink, 'the development reset link should be logged');
  const token = resetLink[1];

  const invalidResponse = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: '0'.repeat(64), newPassword: 'a brand new password' }),
  });
  assert.equal(invalidResponse.status, 400);

  const shortPasswordResponse = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword: 'short' }),
  });
  assert.equal(shortPasswordResponse.status, 400);

  const resetResponse = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword: 'a brand new password' }),
  });
  assert.equal(resetResponse.status, 200);
  assert.match((await resetResponse.json()).message, /reset/i);

  const reusedResponse = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword: 'another new password' }),
  });
  assert.equal(reusedResponse.status, 400);

  const oldPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ada@example.com', password: 'correct horse battery' }),
  });
  assert.equal(oldPasswordLogin.status, 401);

  const newPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ada@example.com', password: 'a brand new password' }),
  });
  assert.equal(newPasswordLogin.status, 200);
});
