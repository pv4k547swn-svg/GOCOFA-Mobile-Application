import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

const { createApp } = await import('../src/app.js');

const readerId = '00000000-0000-4000-8000-000000000041';
const deniedId = '00000000-0000-4000-8000-000000000042';
const adminId = '00000000-0000-4000-8000-000000000043';
const farmerId = '00000000-0000-4000-8000-000000000044';

function createMemoryPool() {
  return {
    async query(sql, values = []) {
      if (sql.includes('permissions.resource = $2')) {
        const allowed = values[0] === readerId || values[0] === adminId;
        return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
      }
      if (sql.includes('FROM loan_applications AS applications')) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('FROM farmers')) {
        return {
          rowCount: 1,
          rows: [{ id: farmerId, full_name: 'Ama Kallon', phone_number: '+23276123456' }],
        };
      }
      throw new Error('Unexpected query in loan route test database.');
    },
  };
}

function tokenFor(userId) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    subject: userId,
    issuer: 'gocofa-api',
    audience: 'gocofa-app',
    expiresIn: '1h',
  });
}

async function startServer(context) {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

test('loan API requires authentication and the loan read permission', async (context) => {
  const baseUrl = await startServer(context);
  const unauthenticated = await fetch(`${baseUrl}/api/loans/applications`);
  assert.equal(unauthenticated.status, 401);

  const denied = await fetch(`${baseUrl}/api/loans/applications`, {
    headers: { Authorization: `Bearer ${tokenFor(deniedId)}` },
  });
  assert.equal(denied.status, 403);

  const deniedCreate = await fetch(`${baseUrl}/api/loans/applications`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenFor(deniedId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ applicationType: 'individual' }),
  });
  assert.equal(deniedCreate.status, 403);

  const allowed = await fetch(`${baseUrl}/api/loans/applications`, {
    headers: { Authorization: `Bearer ${tokenFor(readerId)}` },
  });
  assert.equal(allowed.status, 200);
  assert.deepEqual((await allowed.json()).applications, []);
});

test('loan farmer search route is mounted and permission protected', async (context) => {
  const baseUrl = await startServer(context);
  const unauthenticated = await fetch(`${baseUrl}/api/loans/farmers`);
  assert.equal(unauthenticated.status, 401);

  const denied = await fetch(`${baseUrl}/api/loans/farmers`, {
    headers: { Authorization: `Bearer ${tokenFor(deniedId)}` },
  });
  assert.equal(denied.status, 403);

  const allowed = await fetch(`${baseUrl}/api/loans/farmers?search=Ama`, {
    headers: { Authorization: `Bearer ${tokenFor(readerId)}` },
  });
  assert.equal(allowed.status, 200);
  assert.deepEqual((await allowed.json()).farmers, [
    { id: farmerId, fullName: 'Ama Kallon', phoneNumber: '+23276123456' },
  ]);
});
