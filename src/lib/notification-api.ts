import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport } from './offline-client';

export type NotificationAudience = 'all' | 'selected';
export type NotificationAccountRole = 'admin' | 'user' | 'agent' | 'field_officer';

export type UserNotification = {
  id: string;
  title: string;
  message: string;
  createdByName: string;
  createdAt: string;
  readAt: string | null;
};

export type NotificationPage = {
  notifications: UserNotification[];
  unreadCount: number;
  hasMore: boolean;
  nextOffset: number;
};

export type NotificationRecipient = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: NotificationAccountRole;
};

export type AdminNotification = {
  id: string;
  title: string;
  message: string;
  audience: NotificationAudience;
  createdByName: string;
  createdAt: string;
  recipientCount: number;
  readCount: number;
};

export type AuditLogEntry = {
  id: string;
  actorId: string | null;
  actorRole: string;
  actorName: string;
  action: 'create' | 'update' | 'delete' | 'upload';
  resource: string;
  routePattern: string;
  resourceId: string | null;
  requestMethod: string;
  changedFields: string[];
  statusCode: number;
  createdAt: string;
};

export type NotificationListPage<T> = {
  items: T[];
  hasMore: boolean;
  nextOffset: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRole(value: unknown): value is NotificationAccountRole {
  return value === 'admin' ||
    value === 'user' ||
    value === 'agent' ||
    value === 'field_officer';
}

function parsePageState(value: Record<string, unknown>) {
  if (
    typeof value.hasMore !== 'boolean' ||
    typeof value.nextOffset !== 'number' ||
    !Number.isSafeInteger(value.nextOffset) ||
    value.nextOffset < 0
  ) {
    throw new Error('The server returned invalid notification pagination data.');
  }
  return { hasMore: value.hasMore, nextOffset: value.nextOffset };
}

function parseUserNotification(value: unknown): UserNotification {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.message !== 'string' ||
    typeof value.createdByName !== 'string' ||
    typeof value.createdAt !== 'string' ||
    !(typeof value.readAt === 'string' || value.readAt === null)
  ) {
    throw new Error('The server returned an invalid notification.');
  }
  return {
    id: value.id,
    title: value.title,
    message: value.message,
    createdByName: value.createdByName,
    createdAt: value.createdAt,
    readAt: value.readAt,
  };
}

function parseRecipient(value: unknown): NotificationRecipient {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.fullName !== 'string' ||
    !(typeof value.email === 'string' || value.email === null) ||
    !(typeof value.phone === 'string' || value.phone === null) ||
    !isRole(value.role)
  ) {
    throw new Error('The server returned an invalid notification recipient.');
  }
  return {
    id: value.id,
    fullName: value.fullName,
    email: value.email,
    phone: value.phone,
    role: value.role,
  };
}

function parseAdminNotification(value: unknown): AdminNotification {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.message !== 'string' ||
    (value.audience !== 'all' && value.audience !== 'selected') ||
    typeof value.createdByName !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.recipientCount !== 'number' ||
    !Number.isSafeInteger(value.recipientCount) ||
    typeof value.readCount !== 'number' ||
    !Number.isSafeInteger(value.readCount)
  ) {
    throw new Error('The server returned an invalid sent notification.');
  }

  return {
    id: value.id,
    title: value.title,
    message: value.message,
    audience: value.audience,
    createdByName: value.createdByName,
    createdAt: value.createdAt,
    recipientCount: value.recipientCount,
    readCount: value.readCount,
  };
}

function parseAuditLog(value: unknown): AuditLogEntry {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !(typeof value.actorId === 'string' || value.actorId === null) ||
    typeof value.actorRole !== 'string' ||
    typeof value.actorName !== 'string' ||
    (value.action !== 'create' &&
      value.action !== 'update' &&
      value.action !== 'delete' &&
      value.action !== 'upload') ||
    typeof value.resource !== 'string' ||
    typeof value.routePattern !== 'string' ||
    !(typeof value.resourceId === 'string' || value.resourceId === null) ||
    typeof value.requestMethod !== 'string' ||
    !Array.isArray(value.changedFields) ||
    value.changedFields.some((field) => typeof field !== 'string') ||
    typeof value.statusCode !== 'number' ||
    !Number.isSafeInteger(value.statusCode) ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error('The server returned an invalid audit log entry.');
  }
  return {
    id: value.id,
    actorId: value.actorId,
    actorRole: value.actorRole,
    actorName: value.actorName,
    action: value.action,
    resource: value.resource,
    routePattern: value.routePattern,
    resourceId: value.resourceId,
    requestMethod: value.requestMethod,
    changedFields: value.changedFields as string[],
    statusCode: value.statusCode,
    createdAt: value.createdAt,
  };
}

async function requestNotificationJson(
  token: string,
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
  } catch (error) {
    throw error instanceof Error
      ? error
      : new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The notification request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

export async function getUserNotifications(
  token: string,
  offset = 0,
  limit = 50,
): Promise<NotificationPage> {
  const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  const payload = await requestNotificationJson(token, `/api/notifications?${query}`);
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.notifications) ||
    typeof payload.unreadCount !== 'number' ||
    !Number.isSafeInteger(payload.unreadCount) ||
    payload.unreadCount < 0
  ) {
    throw new Error('The server returned an invalid notification inbox.');
  }
  return {
    notifications: payload.notifications.map(parseUserNotification),
    unreadCount: payload.unreadCount,
    ...parsePageState(payload),
  };
}

export async function markUserNotificationRead(
  token: string,
  notificationId: string,
): Promise<string> {
  const payload = await requestNotificationJson(
    token,
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PUT' },
  );
  if (!isRecord(payload) || typeof payload.readAt !== 'string') {
    throw new Error('The server returned an invalid notification read status.');
  }
  return payload.readAt;
}

export async function markAllUserNotificationsRead(token: string): Promise<number> {
  const payload = await requestNotificationJson(token, '/api/notifications/read', {
    method: 'PUT',
  });
  if (
    !isRecord(payload) ||
    typeof payload.updatedCount !== 'number' ||
    !Number.isSafeInteger(payload.updatedCount) ||
    payload.updatedCount < 0 ||
    payload.unreadCount !== 0
  ) {
    throw new Error('The server returned an invalid notification read status.');
  }
  return payload.updatedCount;
}

export async function getNotificationRecipients(
  token: string,
  search: string,
): Promise<{ recipients: NotificationRecipient[]; hasMore: boolean }> {
  const query = new URLSearchParams({ search });
  const payload = await requestNotificationJson(
    token,
    `/api/admin/notification-recipients?${query}`,
  );
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.recipients) ||
    typeof payload.hasMore !== 'boolean'
  ) {
    throw new Error('The server returned an invalid notification recipient list.');
  }
  return {
    recipients: payload.recipients.map(parseRecipient),
    hasMore: payload.hasMore,
  };
}

export async function sendAdminNotification(
  token: string,
  input: {
    title: string;
    message: string;
    audience: NotificationAudience;
    userIds?: string[];
  },
): Promise<AdminNotification> {
  const payload = await requestNotificationJson(token, '/api/admin/notifications', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.notification)) {
    throw new Error('The server returned an invalid notification send response.');
  }
  return parseAdminNotification(payload.notification);
}

async function getAdminListPage<T>(
  token: string,
  path: string,
  offset: number,
  limit: number,
  search: string | undefined,
  key: 'notifications' | 'auditLogs',
  parseItem: (value: unknown) => T,
): Promise<NotificationListPage<T>> {
  const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  if (search !== undefined) query.set('search', search);
  const payload = await requestNotificationJson(token, `${path}?${query}`);
  if (!isRecord(payload) || !Array.isArray(payload[key])) {
    throw new Error('The server returned an invalid notification management response.');
  }
  return {
    items: payload[key].map(parseItem),
    ...parsePageState(payload),
  };
}

export function getAdminNotifications(
  token: string,
  offset = 0,
  limit = 20,
): Promise<NotificationListPage<AdminNotification>> {
  return getAdminListPage(
    token,
    '/api/admin/notifications',
    offset,
    limit,
    undefined,
    'notifications',
    parseAdminNotification,
  );
}

export function getAdminAuditLogs(
  token: string,
  offset = 0,
  limit = 50,
  search = '',
): Promise<NotificationListPage<AuditLogEntry>> {
  return getAdminListPage(
    token,
    '/api/admin/audit-logs',
    offset,
    limit,
    search,
    'auditLogs',
    parseAuditLog,
  );
}
