import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';

import { getAuthSession } from './auth-session';

export type OfflineQueueStatus = 'pending' | 'needs_review';

export type OfflineMutation = {
  id: string;
  localRecordId: string;
  userId: string;
  path: string;
  body: string;
  status: OfflineQueueStatus;
  createdAt: string;
  lastError: string | null;
};

export type OfflineImage = {
  id: string;
  userId: string;
  uri: string;
  fileName: string;
  mimeType: string;
  scope: 'farmer' | 'farm' | 'purchase' | 'product';
};

type CachedResponse = {
  body: string;
  headers: Record<string, string>;
};

type OfflineIdMapping = {
  localId: string;
  serverId: string;
};

type OfflineMutationRow = {
  id: string;
  local_record_id: string;
  user_id: string;
  path: string;
  body: string;
  status: OfflineQueueStatus;
  created_at: string;
  last_error: string | null;
};

type OfflineImageRow = {
  id: string;
  user_id: string;
  uri: string;
  file_name: string;
  mime_type: string;
  scope: OfflineImage['scope'];
};

const webStoragePrefix = 'gocofa.offline.v1.';
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
const offlineStateListeners = new Set<() => void>();

function notifyOfflineStateChanged() {
  offlineStateListeners.forEach((listener) => listener());
}

export function subscribeOfflineState(listener: () => void) {
  offlineStateListeners.add(listener);
  return () => {
    offlineStateListeners.delete(listener);
  };
}

async function getDatabase() {
  databasePromise ??= SQLite.openDatabaseAsync('gocofa-offline.db').then(async (database) => {
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS offline_cache (
        user_id TEXT NOT NULL,
        url TEXT NOT NULL,
        body TEXT NOT NULL,
        headers TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, url)
      );
      CREATE TABLE IF NOT EXISTS offline_mutations (
        id TEXT PRIMARY KEY NOT NULL,
        local_record_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        path TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'needs_review')),
        created_at TEXT NOT NULL,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS offline_mutations_user_created_idx
        ON offline_mutations(user_id, created_at);
      CREATE TABLE IF NOT EXISTS offline_images (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        uri TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        scope TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS offline_id_mappings (
        user_id TEXT NOT NULL,
        local_id TEXT NOT NULL,
        server_id TEXT NOT NULL,
        PRIMARY KEY (user_id, local_id)
      );
    `);
    return database;
  });
  return databasePromise;
}

function getWebStorage() {
  if (Platform.OS !== 'web' || typeof globalThis.localStorage === 'undefined') return null;
  return globalThis.localStorage;
}

function makeLocalId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function webKey(kind: string, userId: string, key: string) {
  return `${webStoragePrefix}${kind}.${encodeURIComponent(userId)}.${encodeURIComponent(key)}`;
}

function parseWebValue<T>(key: string): T | null {
  const storage = getWebStorage();
  const value = storage?.getItem(key);
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    storage?.removeItem(key);
    return null;
  }
}

export async function getOfflineUserId() {
  const session = await getAuthSession();
  return session?.user.id ?? null;
}

export async function getCachedResponse(
  userId: string,
  url: string,
): Promise<CachedResponse | null> {
  const storage = getWebStorage();
  if (storage) return parseWebValue<CachedResponse>(webKey('cache', userId, url));

  const database = await getDatabase();
  const row = await database.getFirstAsync<{ body: string; headers: string }>(
    'SELECT body, headers FROM offline_cache WHERE user_id = ? AND url = ?',
    userId,
    url,
  );
  if (!row) return null;
  try {
    return { body: row.body, headers: JSON.parse(row.headers) as Record<string, string> };
  } catch {
    await database.runAsync(
      'DELETE FROM offline_cache WHERE user_id = ? AND url = ?',
      userId,
      url,
    );
    return null;
  }
}

export async function saveCachedResponse(
  userId: string,
  url: string,
  response: CachedResponse,
) {
  const storage = getWebStorage();
  if (storage) {
    storage.setItem(webKey('cache', userId, url), JSON.stringify(response));
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO offline_cache (user_id, url, body, headers, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, url) DO UPDATE SET
       body = excluded.body,
       headers = excluded.headers,
       updated_at = excluded.updated_at`,
    userId,
    url,
    response.body,
    JSON.stringify(response.headers),
    new Date().toISOString(),
  );
}

export async function invalidateCachedResponses(userId: string) {
  const storage = getWebStorage();
  const prefix = `${webStoragePrefix}cache.${encodeURIComponent(userId)}.`;
  if (storage) {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) storage.removeItem(key);
    }
    return;
  }
  const database = await getDatabase();
  await database.runAsync('DELETE FROM offline_cache WHERE user_id = ?', userId);
}

export async function enqueueOfflineMutation(
  userId: string,
  path: string,
  body: string,
): Promise<OfflineMutation> {
  const mutation: OfflineMutation = {
    id: makeLocalId(),
    localRecordId: makeLocalId(),
    userId,
    path,
    body,
    status: 'pending',
    createdAt: new Date().toISOString(),
    lastError: null,
  };
  const storage = getWebStorage();
  if (storage) {
    storage.setItem(webKey('mutation', userId, mutation.id), JSON.stringify(mutation));
    notifyOfflineStateChanged();
    return mutation;
  }
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO offline_mutations (
       id, local_record_id, user_id, path, body, status, created_at
     )
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    mutation.id,
    mutation.localRecordId,
    userId,
    path,
    body,
    mutation.createdAt,
  );
  notifyOfflineStateChanged();
  return mutation;
}

export async function getOfflineMutations(userId: string): Promise<OfflineMutation[]> {
  const storage = getWebStorage();
  if (storage) {
    const items: OfflineMutation[] = [];
    const prefix = `${webStoragePrefix}mutation.${encodeURIComponent(userId)}.`;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const item = parseWebValue<OfflineMutation>(key);
      if (item) items.push(item);
    }
    return items.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }
  const database = await getDatabase();
  const rows = await database.getAllAsync<OfflineMutationRow>(
    `SELECT id, local_record_id, user_id, path, body, status, created_at, last_error
     FROM offline_mutations
     WHERE user_id = ?
     ORDER BY created_at`,
    userId,
  );
  return rows.map((row) => ({
    id: row.id,
    localRecordId: row.local_record_id,
    userId: row.user_id,
    path: row.path,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    lastError: row.last_error,
  }));
}

export async function setOfflineMutationReview(
  userId: string,
  mutationId: string,
  message: string,
) {
  const storage = getWebStorage();
  if (storage) {
    const key = webKey('mutation', userId, mutationId);
    const mutation = parseWebValue<OfflineMutation>(key);
    if (mutation) {
      storage.setItem(key, JSON.stringify({
        ...mutation,
        status: 'needs_review',
        lastError: message,
      }));
      notifyOfflineStateChanged();
    }
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    `UPDATE offline_mutations SET status = 'needs_review', last_error = ?
     WHERE id = ? AND user_id = ?`,
    message,
    mutationId,
    userId,
  );
  notifyOfflineStateChanged();
}

export async function resetOfflineMutationForRetry(userId: string, mutationId: string) {
  const storage = getWebStorage();
  if (storage) {
    const key = webKey('mutation', userId, mutationId);
    const mutation = parseWebValue<OfflineMutation>(key);
    if (mutation) {
      storage.setItem(key, JSON.stringify({ ...mutation, status: 'pending', lastError: null }));
      notifyOfflineStateChanged();
    }
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    `UPDATE offline_mutations SET status = 'pending', last_error = NULL
     WHERE id = ? AND user_id = ?`,
    mutationId,
    userId,
  );
  notifyOfflineStateChanged();
}

export async function deleteOfflineMutation(userId: string, mutationId: string) {
  const storage = getWebStorage();
  if (storage) {
    storage.removeItem(webKey('mutation', userId, mutationId));
    notifyOfflineStateChanged();
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    'DELETE FROM offline_mutations WHERE id = ? AND user_id = ?',
    mutationId,
    userId,
  );
  notifyOfflineStateChanged();
}

export async function saveOfflineImage(image: OfflineImage) {
  const storage = getWebStorage();
  if (storage) {
    storage.setItem(webKey('image', image.userId, image.id), JSON.stringify(image));
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO offline_images (id, user_id, uri, file_name, mime_type, scope)
     VALUES (?, ?, ?, ?, ?, ?)`,
    image.id,
    image.userId,
    image.uri,
    image.fileName,
    image.mimeType,
    image.scope,
  );
}

export async function getOfflineImage(userId: string, imageId: string): Promise<OfflineImage | null> {
  const storage = getWebStorage();
  if (storage) return parseWebValue<OfflineImage>(webKey('image', userId, imageId));
  const database = await getDatabase();
  const row = await database.getFirstAsync<OfflineImageRow>(
    `SELECT id, user_id, uri, file_name, mime_type, scope
     FROM offline_images WHERE id = ? AND user_id = ?`,
    imageId,
    userId,
  );
  return row
    ? {
        id: row.id,
        userId: row.user_id,
        uri: row.uri,
        fileName: row.file_name,
        mimeType: row.mime_type,
        scope: row.scope,
      }
    : null;
}

export async function deleteOfflineImage(userId: string, imageId: string) {
  const storage = getWebStorage();
  if (storage) {
    storage.removeItem(webKey('image', userId, imageId));
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    'DELETE FROM offline_images WHERE id = ? AND user_id = ?',
    imageId,
    userId,
  );
}

export async function setOfflineIdMapping(
  userId: string,
  localId: string,
  serverId: string,
) {
  const storage = getWebStorage();
  if (storage) {
    storage.setItem(
      webKey('mapping', userId, localId),
      JSON.stringify({ localId, serverId } satisfies OfflineIdMapping),
    );
    return;
  }
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO offline_id_mappings (user_id, local_id, server_id)
     VALUES (?, ?, ?)
     ON CONFLICT (user_id, local_id) DO UPDATE SET server_id = excluded.server_id`,
    userId,
    localId,
    serverId,
  );
}

export async function getOfflineIdMapping(userId: string, localId: string) {
  const storage = getWebStorage();
  if (storage) {
    return parseWebValue<OfflineIdMapping>(webKey('mapping', userId, localId))?.serverId ?? null;
  }
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ server_id: string }>(
    'SELECT server_id FROM offline_id_mappings WHERE user_id = ? AND local_id = ?',
    userId,
    localId,
  );
  return row?.server_id ?? null;
}
