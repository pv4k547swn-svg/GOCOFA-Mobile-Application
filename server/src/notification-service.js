const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NotificationInputError extends Error {}

export function parseCreateNotificationInput(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const audience = body?.audience;

  if (!title || title.length > 120) {
    throw new NotificationInputError('title must contain 1 to 120 characters.');
  }
  if (!message || message.length > 2000) {
    throw new NotificationInputError('message must contain 1 to 2000 characters.');
  }
  if (audience !== 'all' && audience !== 'selected') {
    throw new NotificationInputError('audience must be all or selected.');
  }

  if (audience === 'all') {
    return { title, message, audience, userIds: [] };
  }

  const userIds = body?.userIds;
  if (
    !Array.isArray(userIds) ||
    userIds.length === 0 ||
    userIds.length > 500 ||
    userIds.some((id) => typeof id !== 'string' || !uuidPattern.test(id)) ||
    new Set(userIds).size !== userIds.length
  ) {
    throw new NotificationInputError(
      'userIds must contain 1 to 500 distinct valid user IDs for a selected audience.',
    );
  }
  return { title, message, audience, userIds };
}

export function parseListOptions(query) {
  const limitValue = query?.limit;
  const offsetValue = query?.offset;
  if (
    (limitValue !== undefined && typeof limitValue !== 'string') ||
    (offsetValue !== undefined && typeof offsetValue !== 'string')
  ) {
    return { error: 'limit and offset must be single integer values.' };
  }
  const limit = limitValue === undefined ? 50 : Number(limitValue);
  const offset = offsetValue === undefined ? 0 : Number(offsetValue);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return { error: 'limit must be an integer from 1 to 100.' };
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000) {
    return { error: 'offset must be a non-negative integer no greater than 1000000.' };
  }
  return { value: { limit, offset } };
}

export async function createNotification(pool, actorId, input) {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const notificationResult = await client.query(
      `INSERT INTO notifications (
         title, message, audience, created_by, created_by_name
       )
       SELECT $1, $2, $3, users.id, users.full_name
       FROM users
       WHERE users.id = $4
       RETURNING id, title, message, audience, created_by_name, created_at`,
      [input.title, input.message, input.audience, actorId],
    );
    const notification = notificationResult.rows[0];
    if (!notification) {
      throw new Error('The notification sender account could not be found.');
    }

    const recipientResult = input.audience === 'all'
      ? await client.query(
        `INSERT INTO notification_recipients (notification_id, user_id)
         SELECT $1, users.id
         FROM users
         RETURNING user_id`,
        [notification.id],
      )
      : await client.query(
        `INSERT INTO notification_recipients (notification_id, user_id)
         SELECT $1, users.id
         FROM users
         WHERE users.id = ANY($2::uuid[])
         RETURNING user_id`,
        [notification.id, input.userIds],
      );

    if (input.audience === 'selected' && recipientResult.rowCount !== input.userIds.length) {
      throw new NotificationInputError('One or more selected users could not be found.');
    }
    if (recipientResult.rowCount === 0) {
      throw new NotificationInputError('There are no users to receive this notification.');
    }

    await client.query('COMMIT');
    transactionStarted = false;
    return {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      audience: notification.audience,
      createdByName: notification.created_by_name,
      createdAt: notification.created_at,
      recipientCount: recipientResult.rowCount,
      readCount: 0,
    };
  } catch (error) {
    if (transactionStarted) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getNotificationRecipients(pool, search) {
  const result = await pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE $1 = ''
        OR users.full_name ILIKE '%' || $1 || '%'
        OR users.email ILIKE '%' || $1 || '%'
        OR users.phone ILIKE '%' || $1 || '%'
        OR roles.name ILIKE '%' || $1 || '%'
     ORDER BY roles.name, users.full_name
     LIMIT 1001`,
    [search],
  );
  const hasMore = result.rows.length > 1000;
  return {
    recipients: result.rows.slice(0, 1000).map((recipient) => ({
      id: recipient.id,
      fullName: recipient.full_name,
      email: recipient.email,
      phone: recipient.phone,
      role: recipient.role,
    })),
    hasMore,
  };
}

export async function getAdminNotifications(pool, { limit, offset }) {
  const result = await pool.query(
    `SELECT notifications.id, notifications.title, notifications.message,
            notifications.audience, notifications.created_by_name,
            notifications.created_at,
            COUNT(recipients.user_id)::int AS recipient_count,
            COUNT(recipients.read_at)::int AS read_count
     FROM notifications
     LEFT JOIN notification_recipients AS recipients
       ON recipients.notification_id = notifications.id
     GROUP BY notifications.id
     ORDER BY notifications.created_at DESC, notifications.id DESC
     LIMIT $1 OFFSET $2`,
    [limit + 1, offset],
  );
  const hasMore = result.rows.length > limit;
  return {
    notifications: result.rows.slice(0, limit).map((notification) => ({
      id: notification.id,
      title: notification.title,
      message: notification.message,
      audience: notification.audience,
      createdByName: notification.created_by_name,
      createdAt: notification.created_at,
      recipientCount: Number(notification.recipient_count),
      readCount: Number(notification.read_count),
    })),
    hasMore,
    nextOffset: offset + Math.min(result.rows.length, limit),
  };
}

export async function getAdminAuditLogs(pool, { limit, offset, search }) {
  const result = await pool.query(
    `SELECT id, actor_id, actor_role, actor_name, action, resource,
            route_pattern, resource_id, request_method, changed_fields,
            status_code, created_at
     FROM audit_logs
     WHERE $1 = ''
        OR actor_name ILIKE '%' || $1 || '%'
        OR actor_role ILIKE '%' || $1 || '%'
        OR action ILIKE '%' || $1 || '%'
        OR resource ILIKE '%' || $1 || '%'
        OR resource_id ILIKE '%' || $1 || '%'
     ORDER BY created_at DESC, id DESC
     LIMIT $2 OFFSET $3`,
    [search, limit + 1, offset],
  );
  const hasMore = result.rows.length > limit;
  return {
    auditLogs: result.rows.slice(0, limit).map((entry) => ({
      id: entry.id,
      actorId: entry.actor_id,
      actorRole: entry.actor_role,
      actorName: entry.actor_name,
      action: entry.action,
      resource: entry.resource,
      routePattern: entry.route_pattern,
      resourceId: entry.resource_id,
      requestMethod: entry.request_method,
      changedFields: entry.changed_fields,
      statusCode: Number(entry.status_code),
      createdAt: entry.created_at,
    })),
    hasMore,
    nextOffset: offset + Math.min(result.rows.length, limit),
  };
}

export async function getUserNotifications(pool, userId, { limit, offset }) {
  const [notificationsResult, unreadResult] = await Promise.all([
    pool.query(
      `SELECT notifications.id, notifications.title, notifications.message,
              notifications.created_by_name, notifications.created_at,
              recipients.read_at
       FROM notification_recipients AS recipients
       JOIN notifications ON notifications.id = recipients.notification_id
       WHERE recipients.user_id = $1
       ORDER BY notifications.created_at DESC, notifications.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit + 1, offset],
    ),
    pool.query(
      `SELECT COUNT(*)::int AS unread_count
       FROM notification_recipients
       WHERE user_id = $1 AND read_at IS NULL`,
      [userId],
    ),
  ]);
  const hasMore = notificationsResult.rows.length > limit;
  return {
    notifications: notificationsResult.rows.slice(0, limit).map((notification) => ({
      id: notification.id,
      title: notification.title,
      message: notification.message,
      createdByName: notification.created_by_name,
      createdAt: notification.created_at,
      readAt: notification.read_at,
    })),
    unreadCount: Number(unreadResult.rows[0]?.unread_count ?? 0),
    hasMore,
    nextOffset: offset + Math.min(notificationsResult.rows.length, limit),
  };
}

export async function markUserNotificationRead(pool, userId, notificationId) {
  const result = await pool.query(
    `UPDATE notification_recipients
     SET read_at = COALESCE(read_at, NOW())
     WHERE user_id = $1 AND notification_id = $2
     RETURNING read_at`,
    [userId, notificationId],
  );
  return result.rows[0]?.read_at ?? null;
}

export async function markAllUserNotificationsRead(pool, userId) {
  const result = await pool.query(
    `UPDATE notification_recipients
     SET read_at = NOW()
     WHERE user_id = $1 AND read_at IS NULL
     RETURNING notification_id`,
    [userId],
  );
  return result.rowCount;
}
