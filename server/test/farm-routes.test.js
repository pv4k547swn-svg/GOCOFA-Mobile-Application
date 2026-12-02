import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-api-key';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret';

const { createApp } = await import('../src/app.js');

const readerId = '00000000-0000-4000-8000-000000000031';
const creatorId = '00000000-0000-4000-8000-000000000032';
const adminId = '00000000-0000-4000-8000-000000000033';
const farmerId = '00000000-0000-4000-8000-000000000039';
const farmId = '00000000-0000-4000-8000-000000000040';
const permissions = new Map([
  [readerId, new Map([['module_farm_gps_mapping', new Set(['read'])]])],
  [creatorId, new Map([['module_farm_gps_mapping', new Set(['read', 'create'])]])],
]);
const roles = new Map([[adminId, 'admin']]);

function createMemoryPool() {
  const farms = [];
  let photoId = 0;
  const findFarmRows = (userId, requestedFarmId) => farms
    .filter((farm) => requestedFarmId === null || farm.id === requestedFarmId)
    .map((farm) => ({
      ...farm,
      rejection_reason:
        roles.get(userId) === 'admin' ||
        permissions.get(userId)?.get('module_farm_gps_mapping')?.has('create')
          ? farm.rejection_reason
          : null,
    }));

  const execute = async (sql, values = []) => {
    if (sql.includes('INSERT INTO audit_logs')) {
      return { rowCount: 1, rows: [{ id: 'audit-id' }] };
    }

    if (sql.includes('permissions.resource = $2')) {
      const actions = Array.isArray(values[2]) ? values[2] : [values[2]];
      const allowed = roles.get(values[0]) === 'admin' ||
        actions.some((action) => permissions.get(values[0])?.get(values[1])?.has(action));
      return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
    }
    if (sql.includes("roles.name = 'admin'")) {
      const allowed = roles.get(values[0]) === 'admin';
      return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
    }
    if (sql.includes('SELECT farms.id, farms.farm_code')) {
      const rows = findFarmRows(values[0], values[1]);
      return { rowCount: rows.length, rows };
    }
    if (sql.includes('UPDATE farms') && sql.includes('SET verification_status = $2')) {
      const farm = farms.find((item) => item.id === values[0]);
      if (!farm) return { rowCount: 0, rows: [] };
      farm.verification_status = values[1];
      farm.rejection_reason = values[2];
      return { rowCount: 1, rows: [{ id: farm.id }] };
    }
    if (sql.includes('DELETE FROM farms WHERE id = $1')) {
      const index = farms.findIndex((item) => item.id === values[0]);
      if (index < 0) return { rowCount: 0, rows: [] };
      const [farm] = farms.splice(index, 1);
      return { rowCount: 1, rows: [{ id: farm.id }] };
    }
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rowCount: 0, rows: [] };
    }
    if (sql.includes('INSERT INTO farms')) {
      if (values[0] !== farmerId) return { rowCount: 0, rows: [] };
      const farm = {
        id: farmId,
        farm_code: `FARM-${farms.length + 1}`,
        farmer_id: farmerId,
        farmer_name: 'Ada Lovelace',
        latitude: values[1],
        longitude: values[2],
        boundary: JSON.parse(values[3]),
        area_hectares: String(values[4]),
        verification_status: 'pending',
        rejection_reason: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        photos: [],
      };
      farms.push(farm);
      return { rowCount: 1, rows: [{ id: farm.id }] };
    }
    if (sql.includes('INSERT INTO farm_photos')) {
      const farm = farms.find((item) => item.id === values[0]);
      farm.photos.push({
        id: `photo-${++photoId}`,
        secureUrl: values[1],
        publicId: values[2],
      });
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('SELECT id FROM farmers WHERE id = $1')) {
      return { rowCount: values[0] === farmerId ? 1 : 0, rows: values[0] === farmerId ? [{ id: farmerId }] : [] };
    }
    if (sql.includes('SELECT id FROM farms WHERE id = $1')) {
      return { rowCount: farms.some((farm) => farm.id === values[0]) ? 1 : 0, rows: [{ id: values[0] }] };
    }
    if (sql.includes('DELETE FROM farm_photos')) {
      const farm = farms.find((item) => item.id === values[0]);
      if (farm) farm.photos = [];
      return { rowCount: 0, rows: [] };
    }
    throw new Error(`Unexpected farm test query: ${sql}`);
  };

  return {
    query: execute,
    async connect() {
      return { query: execute, release() {} };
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

function createMemoryCache() {
  const entries = new Map();
  return {
    async get(key) {
      return entries.get(key) ?? null;
    },
    async set(key, value) {
      entries.set(key, value);
      return 'OK';
    },
    async incr(key) {
      const value = Number(entries.get(key) ?? 0) + 1;
      entries.set(key, String(value));
      return value;
    },
    async del(key) {
      return entries.delete(key) ? 1 : 0;
    },
  };
}

async function startServer(context, redis = null) {
  const pool = createMemoryPool();
  const server = createApp(pool, redis).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

const validFarm = {
  farmerId,
  latitude: 8.0005,
  longitude: -11.9995,
  boundary: [
    { latitude: 8, longitude: -12 },
    { latitude: 8, longitude: -11.999 },
    { latitude: 8.001, longitude: -11.999 },
  ],
  photos: [{
    secureUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/farms/farm.jpg',
    publicId: 'farms/farm',
  }],
};

test('farm CRUD requires its own permission and submitted farms can be reviewed by admins', async (context) => {
  const baseUrl = await startServer(context);
  const readerHeaders = { Authorization: `Bearer ${tokenFor(readerId)}` };
  const creatorHeaders = { Authorization: `Bearer ${tokenFor(creatorId)}` };
  const adminHeaders = { Authorization: `Bearer ${tokenFor(adminId)}` };

  const forbiddenCreate = await fetch(`${baseUrl}/api/farms`, {
    method: 'POST',
    headers: { ...readerHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify(validFarm),
  });
  assert.equal(forbiddenCreate.status, 403);

  const createdResponse = await fetch(`${baseUrl}/api/farms`, {
    method: 'POST',
    headers: { ...creatorHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify(validFarm),
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).farm;
  assert.equal(created.farmCode, 'FARM-1');
  assert.equal(created.verificationStatus, 'pending');
  assert.equal(created.latitude, validFarm.latitude);
  assert.equal(created.longitude, validFarm.longitude);
  assert.ok(created.areaHectares > 0);

  const readerList = await fetch(`${baseUrl}/api/farms`, { headers: readerHeaders });
  assert.equal(readerList.status, 200);
  assert.equal((await readerList.json()).farms.length, 1);

  const nonAdminReview = await fetch(`${baseUrl}/api/farms/${farmId}/review`, {
    method: 'PUT',
    headers: { ...creatorHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(nonAdminReview.status, 403);

  const verifiedResponse = await fetch(`${baseUrl}/api/farms/${farmId}/review`, {
    method: 'PUT',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(verifiedResponse.status, 200);
  assert.equal((await verifiedResponse.json()).farm.verificationStatus, 'verified');
});

test('farm photo uploads require farm permissions without granting farmer-upload access', async (context) => {
  const baseUrl = await startServer(context);
  const creatorHeaders = { Authorization: `Bearer ${tokenFor(creatorId)}` };

  const farmerUpload = await fetch(`${baseUrl}/api/media/upload`, {
    method: 'POST',
    headers: creatorHeaders,
  });
  assert.equal(farmerUpload.status, 403);

  const farmUpload = await fetch(`${baseUrl}/api/media/farms/upload`, {
    method: 'POST',
    headers: creatorHeaders,
  });
  assert.equal(farmUpload.status, 400);
});

test('farm list cache is per-user and invalidated by successful writes', async (context) => {
  const baseUrl = await startServer(context, createMemoryCache());
  const creatorHeaders = { Authorization: `Bearer ${tokenFor(creatorId)}` };
  const readerHeaders = { Authorization: `Bearer ${tokenFor(readerId)}` };

  const firstList = await fetch(`${baseUrl}/api/farms`, { headers: creatorHeaders });
  assert.equal(firstList.headers.get('x-cache'), 'MISS');
  assert.equal((await firstList.json()).farms.length, 0);

  const cachedList = await fetch(`${baseUrl}/api/farms`, { headers: creatorHeaders });
  assert.equal(cachedList.headers.get('x-cache'), 'HIT');
  assert.equal((await cachedList.json()).farms.length, 0);

  const createResponse = await fetch(`${baseUrl}/api/farms`, {
    method: 'POST',
    headers: { ...creatorHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify(validFarm),
  });
  assert.equal(createResponse.status, 201);

  const refreshedList = await fetch(`${baseUrl}/api/farms`, { headers: creatorHeaders });
  assert.equal(refreshedList.headers.get('x-cache'), 'MISS');
  assert.equal((await refreshedList.json()).farms.length, 1);

  const otherUserList = await fetch(`${baseUrl}/api/farms`, { headers: readerHeaders });
  assert.equal(otherUserList.headers.get('x-cache'), 'MISS');
  assert.equal((await otherUserList.json()).farms.length, 1);
});
