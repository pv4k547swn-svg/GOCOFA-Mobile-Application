import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-api-key';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret';

const { createApp } = await import('../src/app.js');

const adminId = '00000000-0000-4000-8000-000000000001';
const agentRoleId = '00000000-0000-4000-8000-000000000002';
const agentUserId = '00000000-0000-4000-8000-000000000003';
const standardUserId = '00000000-0000-4000-8000-000000000004';
const zeroOrderUserId = '00000000-0000-4000-8000-000000000007';
const timestamp = '2026-01-01T00:00:00.000Z';
const agentDirectory = [
  {
    id: agentUserId,
    full_name: 'Agent One',
    email: 'agent@example.com',
    phone: null,
    role_name: 'agent',
    created_at: timestamp,
    updated_at: timestamp,
  },
];
const permissions = [
  { id: '00000000-0000-4000-8000-000000000011', resource: 'agents', action: 'read' },
  { id: '00000000-0000-4000-8000-000000000012', resource: 'agents', action: 'update' },
  {
    id: '00000000-0000-4000-8000-000000000013',
    resource: 'field_officers',
    action: 'read',
  },
  {
    id: '00000000-0000-4000-8000-000000000014',
    resource: 'module_inventory_management',
    action: 'read',
  },
  {
    id: '00000000-0000-4000-8000-000000000015',
    resource: 'module_farmer_management',
    action: 'create',
  },
];

function createMemoryPool() {
  const roles = [
    { id: '00000000-0000-4000-8000-000000000001', name: 'admin' },
    { id: agentRoleId, name: 'agent' },
    { id: '00000000-0000-4000-8000-000000000005', name: 'user' },
    { id: '00000000-0000-4000-8000-000000000006', name: 'field_officer' },
  ];
  const userRoles = new Map([
    [adminId, 'admin'],
    [agentUserId, 'agent'],
    [standardUserId, 'user'],
  ]);
  const directoryUsers = [
    ...agentDirectory.map((user) => ({ ...user })),
    {
      id: standardUserId,
      full_name: 'Standard User',
      email: 'user@example.com',
      phone: null,
      role_name: 'user',
      created_at: timestamp,
      updated_at: timestamp,
    },
    {
      id: zeroOrderUserId,
      full_name: 'Zero Order User',
      email: 'zero-order@example.com',
      phone: null,
      role_name: 'user',
      created_at: timestamp,
      updated_at: timestamp,
    },
  ];
  const marketplaceOrders = [
    {
      buyer_id: standardUserId,
      order_number: 'GCO-2026-001',
      product_code: 'COC-001',
      product_name: 'Grade A Cocoa',
      quantity_kg: '12.5',
      price_per_kg: '55',
      total_cost: '687.5',
      status: 'pending',
      created_at: '2026-01-03T10:00:00.000Z',
      reviewed_at: null,
      rejection_reason: null,
    },
    {
      buyer_id: standardUserId,
      order_number: 'GCO-2026-002',
      product_code: 'COC-002',
      product_name: 'Grade B Cocoa',
      quantity_kg: '8',
      price_per_kg: '40',
      total_cost: '320',
      status: 'confirmed',
      created_at: '2026-01-02T10:00:00.000Z',
      reviewed_at: '2026-01-02T11:00:00.000Z',
      rejection_reason: null,
    },
  ];
  const rolePermissions = new Map([
    ['admin', new Set(permissions.map((item) => item.id))],
    ['agent', new Set(['00000000-0000-4000-8000-000000000015'])],
  ]);
  const auditEvents = [];

  return {
    rolePermissions,
    users: directoryUsers,
    auditEvents,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO audit_logs')) {
        auditEvents.push(values);
        return { rowCount: 1, rows: [{ id: randomUUID() }] };
      }

      if (sql.includes('permissions.resource = $2')) {
        const role = userRoles.get(values[0]);
        const requestedActions = Array.isArray(values[2]) ? values[2] : [values[2]];
        const permission = permissions.find(
          (item) => item.resource === values[1] && requestedActions.includes(item.action),
        );
        const allowed = role === 'admin' ||
          Boolean(permission && rolePermissions.get(role)?.has(permission.id));
        return { rowCount: allowed ? 1 : 0, rows: allowed ? [{}] : [] };
      }

      if (sql.includes("roles.name = 'admin'")) {
        const role = userRoles.get(values[0]);
        return { rowCount: role === 'admin' ? 1 : 0, rows: role === 'admin' ? [{}] : [] };
      }

      if (sql.includes('GROUP BY roles.name')) {
        const rows = [
          { role: 'agent', count: 1 },
          { role: 'field_officer', count: 0 },
          { role: 'user', count: 2 },
        ];
        return { rowCount: rows.length, rows };
      }

      if (sql.includes('generate_series')) {
        const rows = [
          { month: '2026-06', count: 0 },
          { month: '2026-07', count: 0 },
          { month: '2026-08', count: 1 },
          { month: '2026-09', count: 0 },
          { month: '2026-10', count: 1 },
          { month: '2026-11', count: 1 },
        ];
        return { rowCount: rows.length, rows };
      }

      if (sql.includes('LEFT JOIN marketplace_order_requests AS orders')) {
        const rows = directoryUsers
          .filter((user) => user.role_name === 'user')
          .map((user) => {
            const userOrders = marketplaceOrders.filter((order) => order.buyer_id === user.id);
            return {
              id: user.id,
              full_name: user.full_name,
              email: user.email,
              phone: user.phone,
              created_at: user.created_at,
              total_orders: userOrders.length,
              pending_orders: userOrders.filter((order) => order.status === 'pending').length,
              confirmed_orders: userOrders.filter((order) => order.status === 'confirmed').length,
              rejected_orders: userOrders.filter((order) => order.status === 'rejected').length,
              cancelled_orders: userOrders.filter((order) => order.status === 'cancelled').length,
              last_order_at: userOrders[0]?.created_at ?? null,
            };
          });
        return { rowCount: rows.length, rows };
      }

      if (sql.includes("WHERE users.id = $1 AND roles.name = 'user'")) {
        const customer = directoryUsers.find(
          (user) => user.id === values[0] && user.role_name === 'user',
        );
        return { rowCount: customer ? 1 : 0, rows: customer ? [{ id: customer.id }] : [] };
      }

      if (sql.includes('FROM marketplace_order_requests')) {
        const rows = marketplaceOrders
          .filter((order) => order.buyer_id === values[0])
          .sort((left, right) => right.created_at.localeCompare(left.created_at));
        return { rowCount: rows.length, rows };
      }

      if (sql.includes('FROM users') && sql.includes('ORDER BY users.created_at DESC')) {
        const rows = directoryUsers.filter((user) => values[0].includes(user.role_name));
        return { rowCount: rows.length, rows };
      }

      if (sql.includes('INSERT INTO users')) {
        const [fullName, email, phone, passwordHash, role] = values;
        if (directoryUsers.some((user) => (email && user.email === email) || (phone && user.phone === phone))) {
          throw Object.assign(new Error('duplicate'), { code: '23505' });
        }
        const user = {
          id: randomUUID(),
          full_name: fullName,
          email,
          phone,
          password_hash: passwordHash,
          role_name: role,
          created_at: timestamp,
          updated_at: timestamp,
        };
        directoryUsers.push(user);
        userRoles.set(user.id, role);
        return {
          rowCount: 1,
          rows: [{
            id: user.id,
            full_name: fullName,
            email,
            phone,
            created_at: user.created_at,
            updated_at: user.updated_at,
          }],
        };
      }

      if (sql.includes('UPDATE users AS target')) {
        const [userId, role] = values;
        const user = directoryUsers.find((item) => item.id === userId);
        if (!user || userRoles.get(userId) === 'admin') {
          return { rowCount: 0, rows: [] };
        }

        userRoles.set(userId, role);
        user.role_name = role;
        user.updated_at = new Date().toISOString();
        return {
          rowCount: 1,
          rows: [{
            id: user.id,
            full_name: user.full_name,
            email: user.email,
            phone: user.phone,
            created_at: user.created_at,
            updated_at: user.updated_at,
          }],
        };
      }

      if (sql.includes('FROM permissions') && sql.includes('ORDER BY resource, action')) {
        return { rowCount: permissions.length, rows: permissions };
      }

      throw new Error('Unexpected query in test database.');
    },
    async connect() {
      return {
        async query(sql, values = []) {
          if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) {
            return { rowCount: null, rows: [] };
          }

          if (sql.includes('SELECT id, name FROM roles WHERE name = $1')) {
            const role = roles.find((item) => item.name === values[0]);
            return { rowCount: role ? 1 : 0, rows: role ? [role] : [] };
          }

          if (sql.includes('FROM permissions') && sql.includes('ANY($1::text[])')) {
            const requested = new Set(values[0]);
            const rows = permissions
              .filter((permission) => requested.has(`${permission.resource}:${permission.action}`))
              .map((permission) => ({
                id: permission.id,
                key: `${permission.resource}:${permission.action}`,
              }));
            return { rowCount: rows.length, rows };
          }

          if (sql.includes('DELETE FROM role_permissions')) {
            const role = roles.find((item) => item.id === values[0]);
            rolePermissions.set(role.name, new Set());
            return { rowCount: 0, rows: [] };
          }

          if (sql.includes('INSERT INTO role_permissions')) {
            const role = roles.find((item) => item.id === values[0]);
            rolePermissions.set(role.name, new Set(values[1]));
            return { rowCount: values[1].length, rows: [] };
          }

          throw new Error('Unexpected query in test database.');
        },
        release() {},
      };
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

test('only admins can replace role permissions', async (context) => {
  const pool = createMemoryPool();
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const denied = await fetch(`${baseUrl}/api/admin/permissions`, {
    headers: { Authorization: `Bearer ${tokenFor(agentUserId)}` },
  });

  assert.equal(denied.status, 403);

  const assigned = await fetch(`${baseUrl}/api/admin/roles/agent/permissions`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenFor(adminId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ permissions: ['agents:read', 'agents:update'] }),
  });
  assert.equal(assigned.status, 200);
  assert.deepEqual((await assigned.json()).permissions, ['agents:read', 'agents:update']);
  assert.deepEqual(
    [...pool.rolePermissions.get('agent')].sort(),
    [permissions[0].id, permissions[1].id].sort(),
  );

  const moduleAccess = await fetch(`${baseUrl}/api/admin/roles/agent/permissions`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenFor(adminId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      permissions: ['module_inventory_management:read'],
    }),
  });
  assert.equal(moduleAccess.status, 200);
  assert.deepEqual((await moduleAccess.json()).permissions, ['module_inventory_management:read']);

  const adminRoleUpdate = await fetch(`${baseUrl}/api/admin/roles/admin/permissions`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenFor(adminId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ permissions: [] }),
  });
  assert.equal(adminRoleUpdate.status, 400);
});

test('admins can list users by role and invalid roles are rejected', async (context) => {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/users`;
  const headers = { Authorization: `Bearer ${tokenFor(adminId)}` };

  const allUsers = await fetch(baseUrl, { headers });
  assert.equal(allUsers.status, 200);
  assert.deepEqual((await allUsers.json()).users.map((user) => user.role), ['agent', 'user', 'user']);

  const response = await fetch(`${baseUrl}?role=agent`, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).users, [
    {
      id: agentUserId,
      fullName: 'Agent One',
      email: 'agent@example.com',
      phone: null,
      role: 'agent',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ]);

  const denied = await fetch(`${baseUrl}?role=agent`, {
    headers: { Authorization: `Bearer ${tokenFor(agentUserId)}` },
  });
  assert.equal(denied.status, 403);

  const invalidRole = await fetch(`${baseUrl}?role=admin`, { headers });
  assert.equal(invalidRole.status, 400);
});

test('admins can view customer order summaries and customer-specific order history', async (context) => {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/customers`;
  const adminHeaders = { Authorization: `Bearer ${tokenFor(adminId)}` };

  const response = await fetch(baseUrl, { headers: adminHeaders });
  assert.equal(response.status, 200);
  const customers = (await response.json()).customers;
  assert.equal(customers.length, 2);
  assert.deepEqual(customers.find((customer) => customer.id === standardUserId), {
    id: standardUserId,
    fullName: 'Standard User',
    email: 'user@example.com',
    phone: null,
    createdAt: timestamp,
    totalOrders: 2,
    pendingOrders: 1,
    confirmedOrders: 1,
    rejectedOrders: 0,
    cancelledOrders: 0,
    lastOrderAt: '2026-01-03T10:00:00.000Z',
  });
  assert.deepEqual(customers.find((customer) => customer.id === zeroOrderUserId), {
    id: zeroOrderUserId,
    fullName: 'Zero Order User',
    email: 'zero-order@example.com',
    phone: null,
    createdAt: timestamp,
    totalOrders: 0,
    pendingOrders: 0,
    confirmedOrders: 0,
    rejectedOrders: 0,
    cancelledOrders: 0,
    lastOrderAt: null,
  });

  const historyResponse = await fetch(`${baseUrl}/${standardUserId}/orders`, {
    headers: adminHeaders,
  });
  assert.equal(historyResponse.status, 200);
  const orders = (await historyResponse.json()).orders;
  assert.deepEqual(orders.map((order) => order.orderNumber), ['GCO-2026-001', 'GCO-2026-002']);
  assert.equal(orders[0].totalCost, 687.5);
  assert.equal(orders[1].status, 'confirmed');

  const denied = await fetch(`${baseUrl}/${standardUserId}/orders`, {
    headers: { Authorization: `Bearer ${tokenFor(agentUserId)}` },
  });
  assert.equal(denied.status, 403);

  const nonCustomerHistory = await fetch(`${baseUrl}/${agentUserId}/orders`, {
    headers: adminHeaders,
  });
  assert.equal(nonCustomerHistory.status, 404);

  const invalidCustomerId = await fetch(`${baseUrl}/not-a-uuid/orders`, {
    headers: adminHeaders,
  });
  assert.equal(invalidCustomerId.status, 400);
});

test('admins can reassign non-admin user roles but cannot assign the admin role', async (context) => {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/users`;
  const headers = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
  };

  const reassigned = await fetch(`${baseUrl}/${standardUserId}/role`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'field_officer' }),
  });
  assert.equal(reassigned.status, 200);
  assert.equal((await reassigned.json()).user.role, 'field_officer');

  const adminRoleAssignment = await fetch(`${baseUrl}/${standardUserId}/role`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'admin' }),
  });
  assert.equal(adminRoleAssignment.status, 400);

  const administratorReassignment = await fetch(`${baseUrl}/${adminId}/role`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'user' }),
  });
  assert.equal(administratorReassignment.status, 404);

  const denied = await fetch(`${baseUrl}/${standardUserId}/role`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenFor(agentUserId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'agent' }),
  });
  assert.equal(denied.status, 403);
});

test('admins can create users with a supported role and unique sign-in contact', async (context) => {
  const pool = createMemoryPool();
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/users`;
  const headers = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
  };
  const input = {
    fullName: '  New   Field Officer ',
    email: 'officer@example.com',
    password: 'secure-password',
    role: 'field_officer',
  };

  const created = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(created.status, 201);
  const payload = await created.json();
  assert.deepEqual(payload.user, {
    id: pool.users.at(-1).id,
    fullName: 'New Field Officer',
    email: 'officer@example.com',
    phone: null,
    role: 'field_officer',
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  assert.equal('password_hash' in payload.user, false);
  assert.match(pool.users.at(-1).password_hash, /^\$2[aby]\$/);
  assert.equal(pool.auditEvents.length, 1);
  assert.equal(pool.auditEvents[0][0], adminId);
  assert.ok(!JSON.parse(pool.auditEvents[0][6]).includes('password'));

  const invalidRole = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...input, email: 'other@example.com', role: 'admin' }),
  });
  assert.equal(invalidRole.status, 400);

  const duplicate = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(duplicate.status, 409);

  const denied = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenFor(agentUserId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
  });
  assert.equal(denied.status, 403);
});

test('admins can load directory counts and monthly registration analytics', async (context) => {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/analytics`;
  const headers = { Authorization: `Bearer ${tokenFor(adminId)}` };

  const response = await fetch(baseUrl, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    roleCounts: [
      { role: 'agent', count: 1 },
      { role: 'field_officer', count: 0 },
      { role: 'user', count: 2 },
    ],
    monthlyRegistrations: [
      { month: '2026-06', count: 0 },
      { month: '2026-07', count: 0 },
      { month: '2026-08', count: 1 },
      { month: '2026-09', count: 0 },
      { month: '2026-10', count: 1 },
      { month: '2026-11', count: 1 },
    ],
  });

  const denied = await fetch(baseUrl, {
    headers: { Authorization: `Bearer ${tokenFor(agentUserId)}` },
  });
  assert.equal(denied.status, 403);
});

test('users with farmer create permission can request a fixed-folder Cloudinary signature', async (context) => {
  const server = createApp(createMemoryPool()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/media/signature`;
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenFor(agentUserId)}` },
  });
  assert.equal(response.status, 200);

  const signature = await response.json();
  assert.equal(signature.cloudName, 'test-cloud');
  assert.equal(signature.apiKey, 'test-api-key');
  assert.equal(signature.folder, 'gocofa/farmers');
  assert.ok(Math.abs(signature.timestamp - Math.floor(Date.now() / 1000)) <= 2);
  assert.equal(
    signature.signature,
    createHash('sha1')
      .update(`folder=${signature.folder}&timestamp=${signature.timestamp}test-api-secret`)
      .digest('hex'),
  );

  const denied = await fetch(baseUrl, { method: 'POST' });
  assert.equal(denied.status, 401);
});
