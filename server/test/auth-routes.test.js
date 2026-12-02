import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';

const { createApp } = await import('../src/app.js');

function createMemoryPool() {
  const users = [];

  return {
    users,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rowCount: 1, rows: [{ id: randomUUID() }] };
      }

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
          profile_photo_secure_url: null,
          profile_photo_public_id: null,
          role_name: 'user',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        };
        users.push(user);
        return {
          rows: [{
            id: user.id,
            full_name: fullName,
            email,
            phone,
            role_name: 'user',
            created_at: user.created_at,
            updated_at: user.updated_at,
          }],
        };
      }

      if (sql.startsWith('SELECT id, email, phone, password_hash')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        return { rows: user ? [user] : [] };
      }

      if (sql.startsWith('SELECT password_hash FROM users')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        return { rows: user ? [user] : [] };
      }

      if (sql.includes('SET full_name = $2')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        if (users.some((candidate) =>
          candidate.id !== values[0] &&
          ((values[2] && candidate.email === values[2]) || (values[3] && candidate.phone === values[3])),
        )) {
          throw Object.assign(new Error('duplicate'), { code: '23505' });
        }
        Object.assign(user, {
          full_name: values[1],
          email: values[2],
          phone: values[3],
          updated_at: '2026-01-02T00:00:00.000Z',
        });
        return { rows: [{
          ...user,
          role_name: 'user',
        }] };
      }

      if (sql.includes('SET profile_photo_secure_url = $2')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        user.profile_photo_secure_url = values[1];
        user.profile_photo_public_id = values[2];
        return { rowCount: user ? 1 : 0, rows: user ? [{ ...user, role_name: 'user' }] : [] };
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

      if (sql.includes('id = $1')) {
        const user = users.find((candidate) => candidate.id === values[0]);
        return {
          rows: user
            ? [{
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                phone: user.phone,
                profile_photo_secure_url: user.profile_photo_secure_url,
                profile_photo_public_id: user.profile_photo_public_id,
                role_name: user.role_name,
                created_at: user.created_at,
                updated_at: user.updated_at,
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

test('users can update their profile, registered contact, profile photo, and password securely', async (context) => {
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
  const { token } = await signupResponse.json();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const profileResponse = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      fullName: 'Ada Byron',
      email: 'ada.byron@example.com',
      currentPassword: 'correct horse battery',
    }),
  });
  assert.equal(profileResponse.status, 200);
  assert.equal((await profileResponse.json()).user.email, 'ada.byron@example.com');

  const invalidContactMethod = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      fullName: 'Ada Byron',
      phone: '+23276123456',
      currentPassword: 'correct horse battery',
    }),
  });
  assert.equal(invalidContactMethod.status, 400);

  const invalidCurrentPassword = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      fullName: 'Ada Byron',
      email: 'another@example.com',
      currentPassword: 'not the password',
    }),
  });
  assert.equal(invalidCurrentPassword.status, 403);

  const photoResponse = await fetch(`${baseUrl}/api/auth/profile/photo`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      photo: {
        secureUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/profile/ada.jpg',
        publicId: 'profile/ada',
      },
    }),
  });
  assert.equal(photoResponse.status, 200);
  assert.deepEqual((await photoResponse.json()).user.profilePhoto, {
    secureUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/profile/ada.jpg',
    publicId: 'profile/ada',
  });

  const passwordResponse = await fetch(`${baseUrl}/api/auth/password`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      currentPassword: 'correct horse battery',
      newPassword: 'a brand new password',
    }),
  });
  assert.equal(passwordResponse.status, 200);

  const oldPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'ada.byron@example.com',
      password: 'correct horse battery',
    }),
  });
  assert.equal(oldPasswordLogin.status, 401);

  const newPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'ada.byron@example.com',
      password: 'a brand new password',
    }),
  });
  assert.equal(newPasswordLogin.status, 200);
});
