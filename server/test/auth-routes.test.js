import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

const { createApp } = await import('../src/app.js');

function createMemoryPool() {
  const users = [];

  return {
    users,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO users')) {
        const [fullName, email, phone, passwordHash] = values;
        if (users.some((user) => (email && user.email === email) || (phone && user.phone === phone))) {
          throw Object.assign(new Error('duplicate'), { code: '23505' });
        }
        const user = {
          id: randomUUID(),
          full_name: fullName,
          email,
          phone,
          password_hash: passwordHash,
          password_reset_token_hash: null,
          password_reset_expires_at: null,
          role_name: 'user',
        };
        users.push(user);
        return {
          rows: [{ id: user.id, full_name: fullName, email, phone, role_name: 'user' }],
        };
      }

      if (sql.includes('SELECT id FROM users WHERE email = $1')) {
        const user = users.find((candidate) => candidate.email === values[0]);
        return { rows: user ? [{ id: user.id }] : [] };
      }

      if (sql.includes('password_reset_token_hash = NULL')) {
        const [passwordHash, tokenHash] = values;
        const user = users.find(
          (candidate) =>
            candidate.password_reset_token_hash === tokenHash &&
            candidate.password_reset_expires_at > Date.now(),
        );
        if (!user) return { rows: [], rowCount: 0 };
        user.password_hash = passwordHash;
        user.password_reset_token_hash = null;
        user.password_reset_expires_at = null;
        return { rows: [{ id: user.id }], rowCount: 1 };
      }

      if (sql.includes('password_reset_token_hash = $1')) {
        const [tokenHash, userId] = values;
        const user = users.find((candidate) => candidate.id === userId);
        if (user) {
          user.password_reset_token_hash = tokenHash;
          user.password_reset_expires_at = Date.now() + 30 * 60 * 1000;
        }
        return { rows: [], rowCount: user ? 1 : 0 };
      }

      if (sql.includes('password_hash') && sql.includes('WHERE')) {
        const column = sql.includes('email = $1') ? 'email' : 'phone';
        const user = users.find((candidate) => candidate[column] === values[0]);
        return { rows: user ? [user] : [] };
      }

      if (sql.includes('id = $1')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        return {
          rows: user
            ? [{
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                phone: user.phone,
                role_name: user.role_name,
                permissions: ['module_inventory_management:read'],
              }]
            : [],
        };
      }

      if (sql.includes('SELECT 1')) {
        return { rows: [{ '?column?': 1 }] };
      }

      throw new Error('Unexpected query in test database.');
    },
  };
}

test('signup, login, and authenticated profile routes work', async (context) => {
  const pool = createMemoryPool();
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const signupResponse = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'correct horse battery',
    }),
  });
  assert.equal(signupResponse.status, 201);

  const signup = await signupResponse.json();
  assert.equal(signup.user.fullName, 'Ada Lovelace');
  assert.equal(signup.user.role, 'user');
  assert.equal('password_hash' in signup.user, false);
  assert.match(pool.users[0].password_hash, /^\$2[aby]\$/);

  const duplicateResponse = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'correct horse battery',
    }),
  });
  assert.equal(duplicateResponse.status, 409);

  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'ada@example.com',
      password: 'correct horse battery',
    }),
  });
  assert.equal(loginResponse.status, 200);
  const login = await loginResponse.json();

  const profileResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${login.token}` },
  });
  assert.equal(profileResponse.status, 200);
  const profile = await profileResponse.json();
  assert.equal(profile.user.email, 'ada@example.com');
  assert.equal(profile.user.role, 'user');
  assert.deepEqual(profile.user.permissions, ['module_inventory_management:read']);

  const invalidLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ada@example.com', password: 'wrong password' }),
  });
  assert.equal(invalidLoginResponse.status, 401);
});

test('password reset emails are generic and reset tokens are single-use and expire', async (context) => {
  const pool = createMemoryPool();
  const app = createApp(pool);
  const resetEmails = [];
  app.locals.sendPasswordResetEmail = async (email, token) => {
    resetEmails.push({ email, token });
  };
  pool.users.push({
    id: randomUUID(),
    full_name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: null,
    password_hash: await bcrypt.hash('correct horse battery', 12),
    password_reset_token_hash: null,
    password_reset_expires_at: null,
    role_name: 'user',
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const unknownEmailResponse = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com' }),
  });
  const unknownEmailMessage = await unknownEmailResponse.json();
  assert.equal(unknownEmailResponse.status, 200);
  assert.equal(resetEmails.length, 0);

  const forgotResponse = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ' ADA@example.com ' }),
  });
  assert.equal(forgotResponse.status, 200);
  assert.deepEqual(await forgotResponse.json(), unknownEmailMessage);
  assert.equal(resetEmails.length, 1);

  const token = resetEmails[0].token;
  assert.match(token, /^[a-f0-9]{64}$/);
  const resetResponse = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, password: 'new secure password' }),
  });
  assert.equal(resetResponse.status, 200);
  assert.equal(pool.users[0].password_reset_token_hash, null);
  assert.equal(await bcrypt.compare('new secure password', pool.users[0].password_hash), true);

  const secondForgotResponse = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ada@example.com' }),
  });
  assert.equal(secondForgotResponse.status, 200);
  const expiredToken = resetEmails[1].token;
  pool.users[0].password_reset_expires_at = Date.now() - 1;
  const expiredTokenResponse = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: expiredToken, password: 'another secure password' }),
  });
  assert.equal(expiredTokenResponse.status, 400);
});
