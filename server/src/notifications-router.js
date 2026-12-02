import { Router } from 'express';

import { requireAuth } from './middleware/auth.js';
import {
  getUserNotifications,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  parseListOptions,
} from './notification-service.js';

const router = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.use(requireAuth);

router.get('/', async (request, response) => {
  const parsed = parseListOptions(request.query);
  if (parsed.error) return response.status(400).json({ error: parsed.error });
  const result = await getUserNotifications(
    request.app.locals.pool,
    request.auth.userId,
    parsed.value,
  );
  return response.json(result);
});

router.put('/read', async (request, response) => {
  const updatedCount = await markAllUserNotificationsRead(
    request.app.locals.pool,
    request.auth.userId,
  );
  return response.json({ updatedCount, unreadCount: 0 });
});

router.put('/:notificationId/read', async (request, response) => {
  const { notificationId } = request.params;
  if (!uuidPattern.test(notificationId)) {
    return response.status(400).json({ error: 'notificationId must be a UUID.' });
  }
  const readAt = await markUserNotificationRead(
    request.app.locals.pool,
    request.auth.userId,
    notificationId,
  );
  if (!readAt) return response.status(404).json({ error: 'Notification not found.' });
  return response.json({ notificationId, readAt });
});

export default router;
