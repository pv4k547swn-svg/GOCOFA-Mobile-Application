import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

const { createApp } = await import('../src/app.js');
const {
  NotificationInputError,
  createNotification,
  parseCreateNotificationInput,
} = await import('../src/notification-service.js');

const adminId = '00000000-0000-4000-8000-000000000101';
const customerId = '00000000-0000-4000-8000-000000000102';
const agentId = '00000000-0000-4000-8000-000000000103';
const otherId = '00000000-0000-4000-8000-000000000104';

function tokenFor(userId) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    subject: userId,
    issuer: 'gocofa-api',
    audience: 'gocofa-app',
    expiresIn: '1h',
  });
}

function createMemoryPool() {
  const users = [
    { id: adminId, full_name: 'Admin User', email: 'admin@example.com', phone: null, role: 'admin' },
    { id: customerId, full_name: 'Customer One', email: 'customer@example.com', phone: null, role: 'user' },
    { id: agentId, full_name: 'Agent One', email: 'agent@example.com', phone: null, role: 'agent' },
    { id: otherId, full_name: 'Field Officer', email: null, phone: '+23276123456', role: 'field_officer' },
  ];
  const notifications = [];
  const recipients = [];
  const auditLogs = [];

  const execute = async (sql, values = []) => {
    if (sql.includes('INSERT INTO audit_logs')) {
      const actor = users.find((user) => user.id === values[0]);
      auditLogs.push({
        id: randomUUID(),
        actor_id: actor?.id ?? null,
        actor_role: actor?.role ?? 'anonymous',
        actor_name: actor?.full_name ?? 'Anonymous',
        action: values[1],
        resource: values[2],
        route_pattern: values[3],
        resource_id: values[4],
        request_method: values[5],
        changed_fields: JSON.parse(values[6]),
        status_code: values[7],
        created_at: '2026-03-01T10:00:00.000Z',
      });
      return { rowCount: 1, rows: [{ id: auditLogs.at(-1).id }] };
    }

    if (sql.includes("roles.name = 'admin'")) {
      const isAdmin = users.some((user) => user.id === values[0] && user.role === 'admin');
      return { rowCount: isAdmin ? 1 : 0, rows: isAdmin ? [{}] : [] };
    }

    if (sql.includes('FROM users') && sql.includes('ILIKE')) {
      const search = String(values[0]).toLowerCase();
      const rows = users
        .filter((user) => !search || [user.full_name, user.email, user.phone, user.role]
          .some((value) => value?.toLowerCase().includes(search)))
        .map((user) => ({
          id: user.id,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone,
          role: user.role,
        }))
        .slice(0, 1001);
      return { rowCount: rows.length, rows };
    }

    if (sql.includes('SELECT notifications.id') && sql.includes('FROM notification_recipients AS recipients')) {
      const userRows = recipients
        .filter((recipient) => recipient.user_id === values[0])
        .map((recipient) => {
          const notification = notifications.find((item) => item.id === recipient.notification_id);
          return {
            id: notification.id,
            title: notification.title,
            message: notification.message,
            created_by_name: notification.created_by_name,
            created_at: notification.created_at,
            read_at: recipient.read_at,
          };
        })
        .sort((left, right) => right.created_at.localeCompare(left.created_at))
        .slice(values[2], values[2] + values[1]);
      return { rowCount: userRows.length, rows: userRows };
    }

    if (sql.includes('SELECT COUNT(*)::int AS unread_count')) {
      const unreadCount = recipients.filter(
        (recipient) => recipient.user_id === values[0] && recipient.read_at === null,
      ).length;
      return { rowCount: 1, rows: [{ unread_count: unreadCount }] };
    }

    if (sql.includes('SET read_at = COALESCE(read_at, NOW())')) {
      const recipient = recipients.find(
        (item) => item.user_id === values[0] && item.notification_id === values[1],
      );
      if (!recipient) return { rowCount: 0, rows: [] };
      recipient.read_at ??= '2026-03-01T11:00:00.000Z';
      return { rowCount: 1, rows: [{ read_at: recipient.read_at }] };
    }

    if (sql.includes('SET read_at = NOW()') && sql.includes('read_at IS NULL')) {
      const unread = recipients.filter(
        (item) => item.user_id === values[0] && item.read_at === null,
      );
      for (const recipient of unread) recipient.read_at = '2026-03-01T11:00:00.000Z';
      return {
        rowCount: unread.length,
        rows: unread.map((item) => ({ notification_id: item.notification_id })),
      };
    }

    if (sql.includes('GROUP BY notifications.id')) {
      const rows = notifications
        .map((notification) => {
          const deliveryRows = recipients.filter((item) => item.notification_id === notification.id);
          return {
            id: notification.id,
            title: notification.title,
            message: notification.message,
            audience: notification.audience,
            created_by_name: notification.created_by_name,
            created_at: notification.created_at,
            recipient_count: deliveryRows.length,
            read_count: deliveryRows.filter((item) => item.read_at !== null).length,
          };
        })
        .sort((left, right) => right.created_at.localeCompare(left.created_at))
        .slice(values[1], values[1] + values[0]);
      return { rowCount: rows.length, rows };
    }

    if (sql.includes('FROM audit_logs') && sql.includes('SELECT id, actor_id')) {
      const search = String(values[0]).toLowerCase();
      const rows = auditLogs
        .filter((entry) => !search || [
          entry.actor_name,
          entry.actor_role,
          entry.action,
          entry.resource,
          entry.resource_id,
        ].some((value) => value?.toLowerCase().includes(search)))
        .sort((left, right) => right.created_at.localeCompare(left.created_at))
        .slice(values[2], values[2] + values[1]);
      return { rowCount: rows.length, rows };
    }

    throw new Error(`Unexpected notification test query: ${sql}`);
  };

  return {
    users,
    notifications,
    recipients,
    auditLogs,
    query: execute,
    async connect() {
      let snapshot;
      return {
        async query(sql, values = []) {
          if (sql === 'BEGIN') {
            snapshot = {
              notifications: notifications.map((item) => ({ ...item })),
              recipients: recipients.map((item) => ({ ...item })),
            };
            return { rowCount: null, rows: [] };
          }
          if (sql === 'ROLLBACK') {
            notifications.splice(0, notifications.length, ...snapshot.notifications);
            recipients.splice(0, recipients.length, ...snapshot.recipients);
            return { rowCount: null, rows: [] };
          }
          if (sql === 'COMMIT') return { rowCount: null, rows: [] };
          if (sql.includes('INSERT INTO notifications')) {
            const sender = users.find((user) => user.id === values[3]);
            if (!sender) return { rowCount: 0, rows: [] };
            const notification = {
              id: randomUUID(),
              title: values[0],
              message: values[1],
              audience: values[2],
              created_by_name: sender.full_name,
              created_at: '2026-03-01T10:00:00.000Z',
            };
            notifications.push(notification);
            return { rowCount: 1, rows: [notification] };
          }
          if (sql.includes('INSERT INTO notification_recipients')) {
            const notificationId = values[0];
            const recipientsToAdd = sql.includes('ANY($2::uuid[])')
              ? users.filter((user) => values[1].includes(user.id))
              : users;
            for (const user of recipientsToAdd) {
              recipients.push({
                notification_id: notificationId,
                user_id: user.id,
                read_at: null,
              });
            }
            return {
              rowCount: recipientsToAdd.length,
              rows: recipientsToAdd.map((user) => ({ user_id: user.id })),
            };
          }
          return execute(sql, values);
        },
        release() {},
      };
    },
  };
}

async function startServer(context, pool) {
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

test('notification input rejects duplicate or malformed selected recipients', () => {
  assert.throws(
    () => parseCreateNotificationInput({
      title: 'Update',
      message: 'Test',
      audience: 'selected',
      userIds: [customerId, customerId],
    }),
    NotificationInputError,
  );
  assert.throws(
    () => parseCreateNotificationInput({
      title: 'Update',
      message: 'Test',
      audience: 'selected',
      userIds: ['not-a-uuid'],
    }),
    NotificationInputError,
  );
});

test('admins can target or broadcast alerts and recipients can only read their own inbox', async (context) => {
  const pool = createMemoryPool();
  const baseUrl = await startServer(context, pool);
  const adminHeaders = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
  };

  const selectedResponse = await fetch(`${baseUrl}/api/admin/notifications`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      title: 'Delivery update',
      message: 'Your order will be delivered tomorrow.',
      audience: 'selected',
      userIds: [customerId],
    }),
  });
  assert.equal(selectedResponse.status, 201);
  const selected = (await selectedResponse.json()).notification;
  assert.equal(selected.recipientCount, 1);

  const customerInbox = await fetch(`${baseUrl}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId)}` },
  });
  assert.equal(customerInbox.status, 200);
  const customerPage = await customerInbox.json();
  assert.equal(customerPage.unreadCount, 1);
  assert.equal(customerPage.notifications[0].id, selected.id);

  const otherInbox = await fetch(`${baseUrl}/api/notifications`, {
    headers: { Authorization: `Bearer ${tokenFor(otherId)}` },
  });
  assert.deepEqual((await otherInbox.json()).notifications, []);

  const forbiddenRead = await fetch(
    `${baseUrl}/api/notifications/${selected.id}/read`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenFor(otherId)}` },
    },
  );
  assert.equal(forbiddenRead.status, 404);

  const readResponse = await fetch(
    `${baseUrl}/api/notifications/${selected.id}/read`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenFor(customerId)}` },
    },
  );
  assert.equal(readResponse.status, 200);
  assert.equal((await readResponse.json()).notificationId, selected.id);

  const broadcastResponse = await fetch(`${baseUrl}/api/admin/notifications`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      title: 'Service notice',
      message: 'The service will be available throughout the weekend.',
      audience: 'all',
    }),
  });
  assert.equal(broadcastResponse.status, 201);
  const broadcast = (await broadcastResponse.json()).notification;
  assert.equal(broadcast.recipientCount, pool.users.length);

  const sentResponse = await fetch(`${baseUrl}/api/admin/notifications`, {
    headers: { Authorization: `Bearer ${tokenFor(adminId)}` },
  });
  const sentPage = await sentResponse.json();
  assert.equal(sentPage.notifications.length, 2);
  const sentById = new Map(sentPage.notifications.map((item) => [item.id, item]));
  assert.equal(sentById.get(broadcast.id).readCount, 0);
  assert.equal(sentById.get(selected.id).readCount, 1);
  assert.ok(pool.auditLogs.length >= 3);
  assert.ok(pool.auditLogs.every((event) => event.actor_role === 'admin' || event.actor_role === 'user'));
  assert.deepEqual(
    pool.auditLogs.find((event) => event.action === 'create').changed_fields,
    ['audience', 'message', 'title', 'userIds'],
  );
  assert.ok(pool.auditLogs.every((event) =>
    !event.changed_fields.includes('Your order will be delivered tomorrow.'),
  ));

  const markAllResponse = await fetch(`${baseUrl}/api/notifications/read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenFor(customerId)}` },
  });
  assert.equal((await markAllResponse.json()).updatedCount, 1);
  const auditResponse = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${tokenFor(adminId)}` },
  });
  const auditPage = await auditResponse.json();
  assert.ok(auditPage.auditLogs.some((event) => event.actorRole === 'user'));
  assert.ok(auditPage.auditLogs.some((event) => event.actorRole === 'admin'));
});

test('invalid selected recipients roll back the alert transaction', async () => {
  const pool = createMemoryPool();
  const missingUserId = '00000000-0000-4000-8000-000000000199';
  await assert.rejects(
    createNotification(pool, adminId, {
      title: 'Invalid target',
      message: 'This must not be stored.',
      audience: 'selected',
      userIds: [missingUserId],
    }),
    NotificationInputError,
  );
  assert.equal(pool.notifications.length, 0);
  assert.equal(pool.recipients.length, 0);
});
