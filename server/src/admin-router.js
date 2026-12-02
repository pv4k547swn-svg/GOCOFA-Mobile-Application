import bcrypt from 'bcryptjs';
import { Router } from 'express';

import { requireAdmin, requireAuth } from './middleware/auth.js';
import { cacheResponse } from './cache.js';
import { createAdminReport, parseAdminReportInput } from './admin-report-service.js';
import {
  createNotification,
  getAdminAuditLogs,
  getAdminNotifications,
  getNotificationRecipients,
  NotificationInputError,
  parseCreateNotificationInput,
  parseListOptions,
} from './notification-service.js';
import { parseAdminCreateUserInput, ValidationError } from './validation.js';

const router = Router();
const passwordCost = 12;

router.use(requireAuth, requireAdmin);
router.use(cacheResponse());

router.post('/users', async (request, response) => {
  let input;
  try {
    input = parseAdminCreateUserInput(request.body);
  } catch (error) {
    if (error instanceof ValidationError) {
      return response.status(400).json({ error: error.message });
    }
    throw error;
  }

  const passwordHash = await bcrypt.hash(input.password, passwordCost);
  let result;
  try {
    result = await request.app.locals.pool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role_id)
       VALUES ($1, $2, $3, $4, (SELECT id FROM roles WHERE name = $5))
       RETURNING id, full_name, email, phone, created_at, updated_at`,
      [input.fullName, input.email, input.phone, passwordHash, input.role],
    );
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({
        error: 'An account may already use those details.',
      });
    }
    throw error;
  }

  if (!result.rows[0]) {
    throw new Error('The requested role is unavailable.');
  }

  const user = result.rows[0];
  return response.status(201).json({
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: input.role,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    },
  });
});

router.get('/analytics', async (request, response) => {
  const roles = ['user', 'agent', 'field_officer'];
  const [roleCounts, monthlyRegistrations] = await Promise.all([
    request.app.locals.pool.query(
      `SELECT roles.name AS role, COUNT(users.id)::int AS count
       FROM roles
       LEFT JOIN users ON users.role_id = roles.id
       WHERE roles.name = ANY($1::text[])
       GROUP BY roles.name
       ORDER BY roles.name`,
      [roles],
    ),
    request.app.locals.pool.query(
      `WITH months AS (
         SELECT generate_series(
           date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
           date_trunc('month', CURRENT_DATE),
           INTERVAL '1 month'
         )::date AS month
       ),
       registrations AS (
         SELECT date_trunc('month', users.created_at)::date AS month,
                COUNT(users.id)::int AS count
         FROM users
         JOIN roles ON roles.id = users.role_id
         WHERE roles.name = ANY($1::text[])
           AND users.created_at >= (SELECT MIN(month) FROM months)
           AND users.created_at < (
             SELECT MAX(month) + INTERVAL '1 month' FROM months
           )
         GROUP BY 1
       )
       SELECT to_char(months.month, 'YYYY-MM') AS month,
              COALESCE(registrations.count, 0)::int AS count
       FROM months
       LEFT JOIN registrations USING (month)
       ORDER BY months.month`,
      [roles],
    ),
  ]);

  return response.json({
    roleCounts: roleCounts.rows,
    monthlyRegistrations: monthlyRegistrations.rows,
  });
});

router.post('/reports', async (request, response) => {
  const parsed = parseAdminReportInput(request.body);
  if (parsed.error) {
    return response.status(400).json({ error: parsed.error });
  }

  const result = await createAdminReport(request.app.locals.pool, parsed.value);
  if (parsed.value.format === 'summary') {
    return response.json(result);
  }

  const prefix = parsed.value.moduleIds.length === 1 ? 'gocofa-report' : 'gocofa-reports';
  const filename = `${prefix}-${parsed.value.startDate}-to-${parsed.value.endDate}.${result.extension}`;
  response.set('Content-Type', result.contentType);
  response.set('Content-Disposition', `attachment; filename="${filename}"`);
  return response.send(result.file);
});

router.get('/notification-recipients', async (request, response) => {
  const search = request.query.search ?? '';
  if (typeof search !== 'string' || search.length > 100) {
    return response.status(400).json({ error: 'search must be a string no longer than 100 characters.' });
  }
  return response.json(
    await getNotificationRecipients(request.app.locals.pool, search.trim()),
  );
});

router.post('/notifications', async (request, response) => {
  let input;
  try {
    input = parseCreateNotificationInput(request.body);
  } catch (error) {
    if (error instanceof NotificationInputError) {
      return response.status(400).json({ error: error.message });
    }
    throw error;
  }

  try {
    const notification = await createNotification(
      request.app.locals.pool,
      request.auth.userId,
      input,
    );
    return response.status(201).json({ notification });
  } catch (error) {
    if (error instanceof NotificationInputError) {
      return response.status(400).json({ error: error.message });
    }
    throw error;
  }
});

router.get('/notifications', async (request, response) => {
  const parsed = parseListOptions(request.query);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  return response.json(
    await getAdminNotifications(request.app.locals.pool, parsed.value),
  );
});

router.get('/audit-logs', async (request, response) => {
  const parsed = parseListOptions(request.query);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const search = request.query.search ?? '';
  if (typeof search !== 'string' || search.length > 100) {
    return response.status(400).json({ error: 'search must be a string no longer than 100 characters.' });
  }
  return response.json(
    await getAdminAuditLogs(request.app.locals.pool, {
      ...parsed.value,
      search: search.trim(),
    }),
  );
});

router.get('/users', async (request, response) => {
  const { role } = request.query;
  const allowedRoles = ['user', 'agent', 'field_officer'];
  if (role !== undefined && (typeof role !== 'string' || !allowedRoles.includes(role))) {
    return response.status(400).json({
      error: 'role must be user, agent, or field_officer.',
    });
  }

  const roles = role === undefined ? allowedRoles : [role];
  const result = await request.app.locals.pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone,
            users.created_at, users.updated_at,
            roles.name AS role_name
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE roles.name = ANY($1::text[])
     ORDER BY users.created_at DESC, users.full_name`,
    [roles],
  );
  return response.json({
    users: result.rows.map((user) => ({
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role_name,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    })),
  });
});

router.get('/customers', async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone,
            users.created_at, users.updated_at,
            COUNT(orders.id)::int AS total_orders,
            COUNT(orders.id) FILTER (WHERE orders.status = 'pending')::int AS pending_orders,
            COUNT(orders.id) FILTER (WHERE orders.status = 'confirmed')::int AS confirmed_orders,
            COUNT(orders.id) FILTER (WHERE orders.status = 'rejected')::int AS rejected_orders,
            COUNT(orders.id) FILTER (WHERE orders.status = 'cancelled')::int AS cancelled_orders,
            MAX(orders.created_at) AS last_order_at
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN marketplace_order_requests AS orders ON orders.buyer_id = users.id
     WHERE roles.name = 'user'
     GROUP BY users.id
     ORDER BY users.created_at DESC, users.full_name`,
  );
  return response.json({
    customers: result.rows.map((customer) => ({
      id: customer.id,
      fullName: customer.full_name,
      email: customer.email,
      phone: customer.phone,
      createdAt: customer.created_at,
      totalOrders: Number(customer.total_orders),
      pendingOrders: Number(customer.pending_orders),
      confirmedOrders: Number(customer.confirmed_orders),
      rejectedOrders: Number(customer.rejected_orders),
      cancelledOrders: Number(customer.cancelled_orders),
      lastOrderAt: customer.last_order_at,
    })),
  });
});

router.get('/customers/:customerId/orders', async (request, response) => {
  const { customerId } = request.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) {
    return response.status(400).json({ error: 'customerId must be a UUID.' });
  }

  const customerResult = await request.app.locals.pool.query(
    `SELECT users.id
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.id = $1 AND roles.name = 'user'`,
    [customerId],
  );
  if (customerResult.rowCount === 0) {
    return response.status(404).json({ error: 'Customer not found.' });
  }

  const result = await request.app.locals.pool.query(
    `SELECT order_number, product_code, product_name, quantity_kg,
            price_per_kg, total_cost, status, created_at, reviewed_at,
            rejection_reason
     FROM marketplace_order_requests
     WHERE buyer_id = $1
     ORDER BY created_at DESC`,
    [customerId],
  );
  return response.json({
    orders: result.rows.map((order) => ({
      orderNumber: order.order_number,
      productCode: order.product_code,
      productName: order.product_name,
      quantityKg: Number(order.quantity_kg),
      pricePerKg: Number(order.price_per_kg),
      totalCost: Number(order.total_cost),
      status: order.status,
      createdAt: order.created_at,
      reviewedAt: order.reviewed_at,
      rejectionReason: order.rejection_reason,
    })),
  });
});

router.put('/users/:userId/role', async (request, response) => {
  const { userId } = request.params;
  const { role } = request.body ?? {};
  const allowedRoles = ['user', 'agent', 'field_officer'];

  if (typeof role !== 'string' || !allowedRoles.includes(role)) {
    return response.status(400).json({
      error: 'role must be user, agent, or field_officer.',
    });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return response.status(400).json({ error: 'userId must be a UUID.' });
  }

  const result = await request.app.locals.pool.query(
    `UPDATE users AS target
     SET role_id = target_role.id
     FROM roles AS target_role
     WHERE target.id = $1::uuid
       AND target_role.name = $2
       AND target.role_id <> (SELECT id FROM roles WHERE name = 'admin')
     RETURNING target.id, target.full_name, target.email, target.phone,
               target.created_at, target.updated_at`,
    [userId, role],
  );
  if (result.rowCount === 0) {
    return response.status(404).json({
      error: 'User not found or administrator accounts cannot be reassigned.',
    });
  }

  const [user] = result.rows;
  return response.json({
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    },
  });
});

router.get('/permissions', async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT id, resource, action
     FROM permissions
     ORDER BY resource, action`,
  );
  return response.json({
    permissions: result.rows.map((permission) => ({
      id: permission.id,
      resource: permission.resource,
      action: permission.action,
      key: `${permission.resource}:${permission.action}`,
    })),
  });
});

router.get('/roles', async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT roles.id, roles.name, roles.description,
            COALESCE(
              array_agg(permissions.resource || ':' || permissions.action)
                FILTER (WHERE permissions.id IS NOT NULL),
              ARRAY[]::text[]
            ) AS permissions
     FROM roles
     LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
     LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
     GROUP BY roles.id, roles.name, roles.description
     ORDER BY roles.name`,
  );
  return response.json({ roles: result.rows });
});

router.put('/roles/:roleName/permissions', async (request, response) => {
  const { roleName } = request.params;
  const permissionKeys = request.body?.permissions;

  if (
    !Array.isArray(permissionKeys) ||
    permissionKeys.length > 100 ||
    permissionKeys.some((key) => typeof key !== 'string') ||
    new Set(permissionKeys).size !== permissionKeys.length
  ) {
    return response.status(400).json({
      error: 'permissions must be an array of up to 100 unique permission keys.',
    });
  }
  if (roleName === 'admin') {
    return response.status(400).json({ error: 'The admin role retains full access.' });
  }

  const client = await request.app.locals.pool.connect();
  try {
    await client.query('BEGIN');

    const roleResult = await client.query(
      'SELECT id, name FROM roles WHERE name = $1 FOR UPDATE',
      [roleName],
    );
    if (roleResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Role not found.' });
    }

    const permissionResult = await client.query(
      `SELECT id, resource || ':' || action AS key
       FROM permissions
       WHERE resource || ':' || action = ANY($1::text[])`,
      [permissionKeys],
    );
    if (permissionResult.rowCount !== permissionKeys.length) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'One or more permissions are unknown.' });
    }

    const roleId = roleResult.rows[0].id;
    await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
    if (permissionResult.rows.length > 0) {
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT $1, permission_id
         FROM unnest($2::uuid[]) AS permission_id`,
        [roleId, permissionResult.rows.map((permission) => permission.id)],
      );
    }

    await client.query('COMMIT');
    return response.json({
      role: roleName,
      permissions: permissionResult.rows.map((permission) => permission.key).sort(),
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

export default router;
