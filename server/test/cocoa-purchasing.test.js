import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';

const { createApp } = await import('../src/app.js');

const creatorId = '00000000-0000-4000-8000-000000000051';
const readerId = '00000000-0000-4000-8000-000000000052';
const inventoryReaderId = '00000000-0000-4000-8000-000000000053';
const adminId = '00000000-0000-4000-8000-000000000054';
const farmerId = '00000000-0000-4000-8000-000000000055';
const farmId = '00000000-0000-4000-8000-000000000056';
const purchaseId = '00000000-0000-4000-8000-000000000057';
const permissions = new Map([
  [creatorId, new Map([
    ['module_cocoa_purchasing', new Set(['create', 'read', 'update', 'delete'])],
  ])],
  [readerId, new Map([['module_cocoa_purchasing', new Set(['read'])]])],
  [inventoryReaderId, new Map([['module_inventory_management', new Set(['read'])]])],
]);
const roles = new Map([[adminId, 'admin']]);

function createMemoryPool() {
  const purchases = [];
  const receipts = [];
  let photoId = 0;
  const rowsFor = (userId, id = null) => purchases
    .filter((purchase) => id === null || purchase.id === id)
    .map((purchase) => ({
      ...purchase,
      rejection_reason:
        roles.get(userId) === 'admin' ||
        permissions.get(userId)?.get('module_cocoa_purchasing')?.has('create')
          ? purchase.rejection_reason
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
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rowCount: 0, rows: [] };
    }
    if (sql.includes('SELECT id FROM farmers WHERE id = $1')) {
      return { rowCount: values[0] === farmerId ? 1 : 0, rows: [{ id: farmerId }] };
    }
    if (sql.includes('SELECT id FROM farms WHERE id = $1 AND farmer_id = $2')) {
      const found = values[0] === farmId && values[1] === farmerId;
      return { rowCount: found ? 1 : 0, rows: found ? [{ id: farmId }] : [] };
    }
    if (sql.includes('SELECT purchases.id, purchases.transaction_id')) {
      const rows = rowsFor(values[0], values[1]);
      return { rowCount: rows.length, rows };
    }
    if (sql.includes('INSERT INTO cocoa_purchases')) {
      const purchase = {
        id: purchaseId,
        transaction_id: 'COCOA-00000001',
        farmer_id: values[0],
        farmer_name: 'Ada Lovelace',
        farm_id: values[1],
        farm_code: values[1] ? 'FARM-1' : null,
        cost_per_kg: values[2],
        quantity_kg: values[3],
        total_cost: (Number(values[2]) * Number(values[3])).toFixed(2),
        latitude: values[4],
        longitude: values[5],
        location_captured_at: values[6],
        payment_method: values[7],
        payment_provider: values[8],
        payment_proof_secure_url: values[9],
        payment_proof_public_id: values[10],
        purchased_by: values[11],
        receipt_number: null,
        reviewed_by: null,
        reviewed_at: null,
        verification_status: 'pending',
        rejection_reason: null,
        photos: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      purchases.push(purchase);
      return { rowCount: 1, rows: [{ id: purchaseId }] };
    }
    if (sql.includes('INSERT INTO cocoa_purchase_photos')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      purchase.photos.push({
        id: `photo-${++photoId}`,
        secureUrl: values[1],
        publicId: values[2],
      });
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('SELECT id, verification_status FROM cocoa_purchases')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      return purchase
        ? { rowCount: 1, rows: [{ id: purchase.id, verification_status: purchase.verification_status }] }
        : { rowCount: 0, rows: [] };
    }
    if (sql.includes('UPDATE cocoa_purchases') && sql.includes('SET verification_status = $2')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      if (!purchase) return { rowCount: 0, rows: [] };
      purchase.verification_status = values[1];
      purchase.rejection_reason = values[2];
      purchase.reviewed_by = values[3];
      purchase.reviewed_at = new Date().toISOString();
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('UPDATE cocoa_purchases') && sql.includes('SET farmer_id = $2')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      if (!purchase) return { rowCount: 0, rows: [] };
      Object.assign(purchase, {
        farmer_id: values[1],
        farm_id: values[2],
        farm_code: values[2] ? 'FARM-1' : null,
        cost_per_kg: values[3],
        quantity_kg: values[4],
        total_cost: (Number(values[3]) * Number(values[4])).toFixed(2),
        latitude: values[5] ?? purchase.latitude,
        longitude: values[6] ?? purchase.longitude,
        location_captured_at: values[7] ?? purchase.location_captured_at,
        payment_method: values[8],
        payment_provider: values[9],
        payment_proof_secure_url: values[10],
        payment_proof_public_id: values[11],
        verification_status: 'pending',
        rejection_reason: null,
        reviewed_by: null,
        reviewed_at: null,
      });
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('DELETE FROM cocoa_purchase_photos')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      if (purchase) purchase.photos = [];
      return { rowCount: 0, rows: [] };
    }
    if (sql.includes('DELETE FROM cocoa_purchases WHERE id = $1')) {
      const index = purchases.findIndex((item) => item.id === values[0]);
      if (index < 0) return { rowCount: 0, rows: [] };
      purchases.splice(index, 1);
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('INSERT INTO inventory_receipts')) {
      const purchase = purchases.find((item) => item.id === values[0]);
      purchase.receipt_number = `GOCOFA-REC-${String(receipts.length + 1).padStart(8, '0')}`;
      receipts.push({ purchase_id: values[0], received_by: values[1] });
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('SELECT receipts.id, receipts.purchase_id')) {
      return {
        rowCount: receipts.length,
        rows: receipts.map((receipt, index) => {
          const purchase = purchases.find((item) => item.id === receipt.purchase_id);
          return {
            id: `receipt-${index + 1}`,
            purchase_id: receipt.purchase_id,
            received_by: receipt.received_by,
            received_at: purchase.updated_at,
            created_at: purchase.created_at,
            updated_at: purchase.updated_at,
            receipt_number: purchase.receipt_number,
            transaction_id: purchase.transaction_id,
            farmer_id: purchase.farmer_id,
            farmer_name: purchase.farmer_name,
            farm_id: purchase.farm_id,
            farm_code: purchase.farm_code,
            cost_per_kg: purchase.cost_per_kg,
            quantity_kg: purchase.quantity_kg,
            total_cost: purchase.total_cost,
            latitude: purchase.latitude,
            longitude: purchase.longitude,
            location_captured_at: purchase.location_captured_at,
            payment_method: purchase.payment_method,
            payment_provider: purchase.payment_provider,
            payment_proof_secure_url: purchase.payment_proof_secure_url,
            payment_proof_public_id: purchase.payment_proof_public_id,
            photos: purchase.photos.map((photo) => ({
              ...photo,
              createdAt: purchase.created_at,
              updatedAt: purchase.updated_at,
            })),
          };
        }),
      };
    }
    throw new Error(`Unexpected cocoa purchase test query: ${sql}`);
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

async function startServer(context) {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

const purchaseInput = {
  farmerId,
  farmId,
  costPerKg: '12.50',
  quantityKg: '40.125',
  latitude: 8.4657,
  longitude: -13.2317,
  locationCapturedAt: new Date().toISOString(),
  paymentMethod: 'mobile_money',
  paymentProvider: 'africell',
  paymentProof: {
    secureUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/cocoa-purchases/africell-proof.jpg',
    publicId: 'cocoa-purchases/africell-proof',
  },
  photos: [{
    secureUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/cocoa-purchases/cocoa.jpg',
    publicId: 'cocoa-purchases/cocoa',
  }],
};

test('cocoa purchases enforce permissions and only admin verification adds inventory', async (context) => {
  const baseUrl = await startServer(context);
  const headersFor = (userId) => ({
    Authorization: `Bearer ${tokenFor(userId)}`,
    'Content-Type': 'application/json',
  });
  const creatorHeaders = headersFor(creatorId);
  const adminHeaders = headersFor(adminId);
  const inventoryDenied = await fetch(`${baseUrl}/api/inventory`, {
    headers: headersFor(readerId),
  });
  assert.equal(inventoryDenied.status, 403);

  const deniedCreate = await fetch(`${baseUrl}/api/cocoa-purchases`, {
    method: 'POST',
    headers: headersFor(readerId),
    body: JSON.stringify(purchaseInput),
  });
  assert.equal(deniedCreate.status, 403);
  const deniedPhotoUpload = await fetch(`${baseUrl}/api/media/purchases/upload`, {
    method: 'POST',
    headers: headersFor(readerId),
  });
  assert.equal(deniedPhotoUpload.status, 403);

  const createdResponse = await fetch(`${baseUrl}/api/cocoa-purchases`, {
    method: 'POST',
    headers: creatorHeaders,
    body: JSON.stringify(purchaseInput),
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).purchase;
  assert.equal(created.transactionId, 'COCOA-00000001');
  assert.equal(created.totalCost, 501.56);
  assert.equal(created.verificationStatus, 'pending');
  assert.equal(created.farmCode, 'FARM-1');
  assert.equal(created.paymentMethod, 'mobile_money');
  assert.equal(created.paymentProvider, 'africell');
  assert.equal(created.paymentProof.publicId, purchaseInput.paymentProof.publicId);
  assert.equal(created.receiptNumber, null);
  assert.ok(created.createdAt);
  assert.ok(created.updatedAt);

  const deniedReview = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}/review`, {
    method: 'PUT',
    headers: creatorHeaders,
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(deniedReview.status, 403);

  const verifiedResponse = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}/review`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(verifiedResponse.status, 200);
  const verifiedPurchase = (await verifiedResponse.json()).purchase;
  assert.equal(verifiedPurchase.verificationStatus, 'verified');
  assert.equal(verifiedPurchase.receiptNumber, 'GOCOFA-REC-00000001');

  const inventoryResponse = await fetch(`${baseUrl}/api/inventory`, {
    headers: headersFor(inventoryReaderId),
  });
  assert.equal(inventoryResponse.status, 200);
  const inventory = await inventoryResponse.json();
  assert.equal(inventory.totalQuantityKg, 40.125);
  assert.equal(inventory.receipts.length, 1);
  assert.equal(inventory.receipts[0].transactionId, 'COCOA-00000001');
  assert.equal(inventory.receipts[0].receiptNumber, verifiedPurchase.receiptNumber);
  assert.equal(inventory.receipts[0].paymentMethod, 'mobile_money');
  assert.equal(inventory.receipts[0].paymentProvider, 'africell');
  assert.equal(inventory.receipts[0].paymentProof.publicId, purchaseInput.paymentProof.publicId);
  assert.equal(inventory.receipts[0].photos[0].publicId, purchaseInput.photos[0].publicId);
});

test('cocoa purchase validation requires a rejection reason and a farmer-linked farm', async (context) => {
  const baseUrl = await startServer(context);
  const headers = {
    Authorization: `Bearer ${tokenFor(creatorId)}`,
    'Content-Type': 'application/json',
  };
  const mismatchedFarm = await fetch(`${baseUrl}/api/cocoa-purchases`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...purchaseInput,
      farmId: '00000000-0000-4000-8000-000000000099',
    }),
  });
  assert.equal(mismatchedFarm.status, 400);

  const createdResponse = await fetch(`${baseUrl}/api/cocoa-purchases`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      farmerId: purchaseInput.farmerId,
      farmId: null,
      costPerKg: purchaseInput.costPerKg,
      quantityKg: purchaseInput.quantityKg,
      paymentMethod: 'cash',
      paymentProvider: null,
      paymentProof: null,
      photos: purchaseInput.photos,
    }),
  });
  assert.equal(createdResponse.status, 201);
  const createdPurchase = (await createdResponse.json()).purchase;
  assert.equal(createdPurchase.latitude, null);
  assert.equal(createdPurchase.longitude, null);
  assert.equal(createdPurchase.locationCapturedAt, null);
  assert.equal(createdPurchase.paymentMethod, 'cash');

  const rejectedWithoutReason = await fetch(
    `${baseUrl}/api/cocoa-purchases/${purchaseId}/review`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenFor(adminId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'rejected', rejectionReason: ' ' }),
    },
  );
  assert.equal(rejectedWithoutReason.status, 400);

  const verified = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}/review`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenFor(adminId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'verified' }),
  });
  assert.equal(verified.status, 200);

  const inventory = await fetch(`${baseUrl}/api/inventory`, {
    headers: { Authorization: `Bearer ${tokenFor(inventoryReaderId)}` },
  });
  assert.equal(inventory.status, 200);
  const receipt = (await inventory.json()).receipts[0];
  assert.equal(receipt.latitude, null);
  assert.equal(receipt.longitude, null);
  assert.equal(receipt.locationCapturedAt, null);
});

test('cocoa purchase update and delete require their module permissions', async (context) => {
  const baseUrl = await startServer(context);
  const creatorHeaders = {
    Authorization: `Bearer ${tokenFor(creatorId)}`,
    'Content-Type': 'application/json',
  };
  const readerHeaders = {
    Authorization: `Bearer ${tokenFor(readerId)}`,
    'Content-Type': 'application/json',
  };

  const deniedUpdate = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}`, {
    method: 'PUT',
    headers: readerHeaders,
    body: JSON.stringify(purchaseInput),
  });
  assert.equal(deniedUpdate.status, 403);
  const deniedDelete = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}`, {
    method: 'DELETE',
    headers: readerHeaders,
  });
  assert.equal(deniedDelete.status, 403);

  const create = await fetch(`${baseUrl}/api/cocoa-purchases`, {
    method: 'POST',
    headers: creatorHeaders,
    body: JSON.stringify({ ...purchaseInput, farmId: null }),
  });
  assert.equal(create.status, 201);

  const update = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}`, {
    method: 'PUT',
    headers: creatorHeaders,
    body: JSON.stringify({
      ...purchaseInput,
      farmId: null,
      costPerKg: '14.00',
      quantityKg: '1.000',
    }),
  });
  assert.equal(update.status, 200);
  const updated = (await update.json()).purchase;
  assert.equal(updated.totalCost, 14);
  assert.equal(updated.verificationStatus, 'pending');
  const updateWithoutGps = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}`, {
    method: 'PUT',
    headers: creatorHeaders,
    body: JSON.stringify({
      ...purchaseInput,
      farmId: null,
      latitude: null,
      longitude: null,
      locationCapturedAt: null,
      costPerKg: '14.00',
      quantityKg: '1.000',
    }),
  });
  assert.equal(updateWithoutGps.status, 200);
  const purchaseWithRetainedGps = (await updateWithoutGps.json()).purchase;
  assert.equal(purchaseWithRetainedGps.latitude, purchaseInput.latitude);
  assert.equal(purchaseWithRetainedGps.longitude, purchaseInput.longitude);

  const deletion = await fetch(`${baseUrl}/api/cocoa-purchases/${purchaseId}`, {
    method: 'DELETE',
    headers: creatorHeaders,
  });
  assert.equal(deletion.status, 200);
  assert.equal((await deletion.json()).deletedPurchaseId, purchaseId);
});
