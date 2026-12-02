import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-api-key';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret';

const { createApp } = await import('../src/app.js');

const readerId = '00000000-0000-4000-8000-000000000021';
const creatorId = '00000000-0000-4000-8000-000000000022';
const deniedId = '00000000-0000-4000-8000-000000000023';
const adminId = '00000000-0000-4000-8000-000000000024';
const updaterId = '00000000-0000-4000-8000-000000000025';
const deleterId = '00000000-0000-4000-8000-000000000026';
const provinceRows = [
  { id: 1, name: 'Eastern Province' },
  { id: 2, name: 'Northern Province' },
];
const chiefdomRows = [
  { id: 10, province_id: 1, name: 'Dama' },
  { id: 11, province_id: 1, name: 'Dea' },
  { id: 20, province_id: 2, name: 'Biriwa' },
];

function createMemoryPool() {
  const permissions = new Map([
    [readerId, new Set(['read'])],
    [creatorId, new Set(['read', 'create'])],
    [deniedId, new Set()],
    [updaterId, new Set(['read', 'update'])],
    [deleterId, new Set(['read', 'delete'])],
  ]);
  const roles = new Map([[adminId, 'admin']]);
  const farmers = [];
  return {
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rowCount: 1, rows: [{ id: 'audit-id' }] };
      }

      if (sql.includes('permissions.resource = $2')) {
        const requestedActions = Array.isArray(values[2]) ? values[2] : [values[2]];
        const allowed =
          roles.get(values[0]) === 'admin' ||
          requestedActions.some((action) => permissions.get(values[0])?.has(action)) ||
          false;
        return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
      }
      if (sql.includes("roles.name = 'admin'")) {
        const allowed = roles.get(values[0]) === 'admin';
        return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
      }
      if (sql.includes('SELECT id, name FROM provinces')) {
        return { rowCount: provinceRows.length, rows: provinceRows };
      }
      if (sql.includes('FROM chiefdoms') && sql.includes('WHERE province_id = $1')) {
        const rows = chiefdomRows.filter((chiefdom) => chiefdom.province_id === values[0]);
        return { rowCount: rows.length, rows };
      }
      if (sql.includes('WITH selected AS') && sql.includes('INSERT INTO farmers')) {
        const [
          fullName,
          phoneNumber,
          provinceId,
          chiefdomId,
          district,
          community,
          photoUrl,
          publicId,
          cooperativeName,
        ] = values;
        const province = provinceRows.find((item) => item.id === provinceId);
        const chiefdom = chiefdomRows.find(
          (item) => item.id === chiefdomId && item.province_id === provinceId,
        );
        if (!province || !chiefdom) return { rowCount: 0, rows: [] };
        const farmer = {
          id: '00000000-0000-4000-8000-000000000099',
          full_name: fullName,
          phone_number: phoneNumber,
          province_id: provinceId,
          province_name: province.name,
          chiefdom_id: chiefdomId,
          chiefdom_name: chiefdom.name,
          district,
          community,
          profile_photo_url: photoUrl,
          profile_photo_public_id: publicId,
          cooperative_name: cooperativeName,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
          verification_status: 'pending',
          rejection_reason: null,
          reviewed_by: null,
          reviewed_at: null,
        };
        farmers.unshift(farmer);
        return { rowCount: 1, rows: [farmer] };
      }
      if (sql.includes('SET verification_status = $2')) {
        const [farmerId, verificationStatus, rejectionReason, reviewedBy] = values;
        const farmer = farmers.find((item) => item.id === farmerId);
        if (!farmer) return { rowCount: 0, rows: [] };
        farmer.verification_status = verificationStatus;
        farmer.rejection_reason = rejectionReason;
        farmer.reviewed_by = reviewedBy;
        farmer.reviewed_at = '2026-01-02T00:00:00.000Z';
        const province = provinceRows.find((item) => item.id === farmer.province_id);
        const chiefdom = chiefdomRows.find((item) => item.id === farmer.chiefdom_id);
        return {
          rowCount: 1,
          rows: [{ ...farmer, province_name: province.name, chiefdom_name: chiefdom.name }],
        };
      }
      if (sql.includes('SET full_name = $2')) {
        const [
          farmerId,
          fullName,
          phoneNumber,
          provinceId,
          chiefdomId,
          district,
          community,
          photoUrl,
          publicId,
          cooperativeName,
        ] = values;
        const farmer = farmers.find((item) => item.id === farmerId);
        const province = provinceRows.find((item) => item.id === provinceId);
        const chiefdom = chiefdomRows.find(
          (item) => item.id === chiefdomId && item.province_id === provinceId,
        );
        if (!farmer || !province || !chiefdom) return { rowCount: 0, rows: [] };
        Object.assign(farmer, {
          full_name: fullName,
          phone_number: phoneNumber,
          province_id: provinceId,
          province_name: province.name,
          chiefdom_id: chiefdomId,
          chiefdom_name: chiefdom.name,
          district,
          community,
          profile_photo_url: photoUrl,
          profile_photo_public_id: publicId,
          cooperative_name: cooperativeName,
          verification_status: 'pending',
          rejection_reason: null,
          reviewed_by: null,
          reviewed_at: null,
        });
        return { rowCount: 1, rows: [{ ...farmer }] };
      }
      if (sql.includes('SELECT id FROM farmers WHERE id = $1')) {
        const farmer = farmers.find((item) => item.id === values[0]);
        return { rowCount: farmer ? 1 : 0, rows: farmer ? [{ id: farmer.id }] : [] };
      }
      if (sql.includes('DELETE FROM farmers')) {
        const index = farmers.findIndex((item) => item.id === values[0]);
        if (index === -1) return { rowCount: 0, rows: [] };
        const [deletedFarmer] = farmers.splice(index, 1);
        return { rowCount: 1, rows: [{ id: deletedFarmer.id }] };
      }
      if (sql.includes('FROM farmers')) {
        const canSeeReason =
          roles.get(values[0]) === 'admin' || permissions.get(values[0])?.has('create') || false;
        return {
          rowCount: farmers.length,
          rows: farmers.map((farmer) => ({
            ...farmer,
            province_name: provinceRows.find((item) => item.id === farmer.province_id).name,
            chiefdom_name: chiefdomRows.find((item) => item.id === farmer.chiefdom_id).name,
            rejection_reason: canSeeReason ? farmer.rejection_reason : null,
          })),
        };
      }
      throw new Error('Unexpected query in farmer test database.');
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

async function startServer(context, pool = createMemoryPool()) {
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { baseUrl: `http://127.0.0.1:${address.port}`, pool };
}

const validFarmer = {
  fullName: 'Ada Lovelace',
  phoneNumber: '+23276123456',
  provinceId: 1,
  chiefdomId: 10,
  district: 'Kono District',
  community: 'Kono',
  profilePhotoUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/farmer.jpg',
  profilePhotoPublicId: 'farmer',
  cooperativeName: 'Cocoa Co-op',
};

test('province and chiefdom lookups require read permission and filter by province', async (context) => {
  const { baseUrl } = await startServer(context);
  const headers = { Authorization: `Bearer ${tokenFor(readerId)}` };

  const provincesResponse = await fetch(`${baseUrl}/api/farmers/provinces`, { headers });
  assert.equal(provincesResponse.status, 200);
  assert.deepEqual((await provincesResponse.json()).provinces, provinceRows);

  const chiefdomsResponse = await fetch(
    `${baseUrl}/api/farmers/provinces/1/chiefdoms`,
    { headers },
  );
  assert.equal(chiefdomsResponse.status, 200);
  assert.deepEqual(
    (await chiefdomsResponse.json()).chiefdoms.map(({ id, name }) => ({ id, name })),
    [{ id: 10, name: 'Dama' }, { id: 11, name: 'Dea' }],
  );

  const denied = await fetch(`${baseUrl}/api/farmers/provinces`, {
    headers: { Authorization: `Bearer ${tokenFor(deniedId)}` },
  });
  assert.equal(denied.status, 403);
});

test('farmer creation validates province-chiefdom membership and saves authorized records', async (context) => {
  const { baseUrl } = await startServer(context);
  const headers = {
    Authorization: `Bearer ${tokenFor(creatorId)}`,
    'Content-Type': 'application/json',
  };

  const mismatch = await fetch(`${baseUrl}/api/farmers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...validFarmer, provinceId: 2 }),
  });
  assert.equal(mismatch.status, 400);
  assert.match((await mismatch.json()).error, /does not belong/);

  const invalid = await fetch(`${baseUrl}/api/farmers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...validFarmer, phoneNumber: '076123456' }),
  });
  assert.equal(invalid.status, 400);

  const created = await fetch(`${baseUrl}/api/farmers`, {
    method: 'POST',
    headers,
    body: JSON.stringify(validFarmer),
  });
  assert.equal(created.status, 201);
  assert.deepEqual((await created.json()).farmer, {
    id: '00000000-0000-4000-8000-000000000099',
    fullName: 'Ada Lovelace',
    phoneNumber: '+23276123456',
    provinceId: 1,
    provinceName: 'Eastern Province',
    chiefdomId: 10,
    chiefdomName: 'Dama',
    district: 'Kono District',
    community: 'Kono',
    profilePhotoUrl: validFarmer.profilePhotoUrl,
    profilePhotoPublicId: 'farmer',
    cooperativeName: 'Cocoa Co-op',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    verificationStatus: 'pending',
    rejectionReason: null,
  });
});

test('only admins can review farmers and rejection reasons follow create/read access', async (context) => {
  const { baseUrl } = await startServer(context);
  const creatorHeaders = {
    Authorization: `Bearer ${tokenFor(creatorId)}`,
    'Content-Type': 'application/json',
  };
  const adminHeaders = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
  };
  const farmerResponse = await fetch(`${baseUrl}/api/farmers`, {
    method: 'POST',
    headers: creatorHeaders,
    body: JSON.stringify(validFarmer),
  });
  const { farmer } = await farmerResponse.json();
  assert.equal(farmer.verificationStatus, 'pending');

  const deniedReview = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: creatorHeaders,
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(deniedReview.status, 403);

  const missingReason = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'rejected', rejectionReason: '  ' }),
  });
  assert.equal(missingReason.status, 400);

  const verified = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(verified.status, 200);
  assert.equal((await verified.json()).farmer.verificationStatus, 'verified');

  const rejected = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'rejected', rejectionReason: '  Confirm the farm location. ' }),
  });
  assert.equal(rejected.status, 200);
  assert.equal((await rejected.json()).farmer.rejectionReason, 'Confirm the farm location.');

  const readerList = await fetch(`${baseUrl}/api/farmers`, {
    headers: { Authorization: `Bearer ${tokenFor(readerId)}` },
  });
  const readerFarmer = (await readerList.json()).farmers[0];
  assert.equal(readerFarmer.verificationStatus, 'rejected');
  assert.equal(readerFarmer.rejectionReason, null);

  const creatorList = await fetch(`${baseUrl}/api/farmers`, {
    headers: { Authorization: `Bearer ${tokenFor(creatorId)}` },
  });
  assert.equal((await creatorList.json()).farmers[0].rejectionReason, 'Confirm the farm location.');

  const adminList = await fetch(`${baseUrl}/api/farmers`, {
    headers: { Authorization: `Bearer ${tokenFor(adminId)}` },
  });
  assert.equal((await adminList.json()).farmers[0].rejectionReason, 'Confirm the farm location.');

  const reverified = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal((await reverified.json()).farmer.rejectionReason, null);
});

test('farmer update and delete routes enforce module permissions', async (context) => {
  const { baseUrl } = await startServer(context);
  const headersFor = (userId) => ({
    Authorization: `Bearer ${tokenFor(userId)}`,
    'Content-Type': 'application/json',
  });
  const created = await fetch(`${baseUrl}/api/farmers`, {
    method: 'POST',
    headers: headersFor(creatorId),
    body: JSON.stringify(validFarmer),
  });
  const farmer = (await created.json()).farmer;

  const verified = await fetch(`${baseUrl}/api/farmers/${farmer.id}/review`, {
    method: 'PUT',
    headers: headersFor(adminId),
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(verified.status, 200);

  const deniedUpdate = await fetch(`${baseUrl}/api/farmers/${farmer.id}`, {
    method: 'PUT',
    headers: headersFor(readerId),
    body: JSON.stringify({ ...validFarmer, fullName: 'Unauthorized Edit' }),
  });
  assert.equal(deniedUpdate.status, 403);

  const updated = await fetch(`${baseUrl}/api/farmers/${farmer.id}`, {
    method: 'PUT',
    headers: headersFor(updaterId),
    body: JSON.stringify({ ...validFarmer, fullName: 'Ada Updated', community: 'New Community' }),
  });
  assert.equal(updated.status, 200);
  const updatedFarmer = (await updated.json()).farmer;
  assert.equal(updatedFarmer.fullName, 'Ada Updated');
  assert.equal(updatedFarmer.district, 'Kono District');
  assert.equal(updatedFarmer.community, 'New Community');
  assert.equal(updatedFarmer.verificationStatus, 'pending');
  assert.equal(updatedFarmer.rejectionReason, null);

  const deniedDelete = await fetch(`${baseUrl}/api/farmers/${farmer.id}`, {
    method: 'DELETE',
    headers: headersFor(updaterId),
  });
  assert.equal(deniedDelete.status, 403);

  const deleted = await fetch(`${baseUrl}/api/farmers/${farmer.id}`, {
    method: 'DELETE',
    headers: headersFor(deleterId),
  });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).deletedFarmerId, farmer.id);
});

test('image uploads require farmer create or update permission and an image file', async (context) => {
  const { baseUrl } = await startServer(context);
  const denied = await fetch(`${baseUrl}/api/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenFor(deniedId)}` },
  });
  assert.equal(denied.status, 403);

  const missingFile = await fetch(`${baseUrl}/api/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenFor(creatorId)}` },
  });
  assert.equal(missingFile.status, 400);
  assert.match((await missingFile.json()).error, /image file/);

  const updateOnlyMissingFile = await fetch(`${baseUrl}/api/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenFor(updaterId)}` },
  });
  assert.equal(updateOnlyMissingFile.status, 400);
  assert.match((await updateOnlyMissingFile.json()).error, /image file/);
});
