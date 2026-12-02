import { getApiBaseUrl } from './api-url';
import { deleteOfflineImageFile, uploadOfflineImage } from './cloudinary-api';
import * as Network from 'expo-network';
import {
  deleteOfflineImage,
  deleteOfflineMutation,
  enqueueOfflineMutation,
  getCachedResponse,
  getOfflineIdMapping,
  getOfflineImage,
  getOfflineMutations,
  getOfflineUserId,
  invalidateCachedResponses,
  resetOfflineMutationForRetry,
  saveCachedResponse,
  setOfflineIdMapping,
  setOfflineMutationReview,
} from './offline-store';
import type { OfflineMutation } from './offline-store';

const queueableCreatePaths = new Set([
  '/api/farmers',
  '/api/farms',
  '/api/cocoa-purchases',
  '/api/products',
  '/api/marketplace/orders',
]);
const requestTimeoutMs = 12_000;
const syncingUsers = new Set<string>();

export class OfflineMutationQueuedError extends Error {
  constructor(
    readonly queueId: string,
    readonly localRecordId: string,
    message = 'Saved on this device. It will sync when a connection is available.',
    readonly needsReview = false,
  ) {
    super(message);
  }
}

function getBearerToken(options: RequestInit) {
  const headers = new Headers(options.headers);
  const authorization = headers.get('authorization') ?? '';
  return /^Bearer\s+(.+)$/i.exec(authorization)?.[1] ?? null;
}

function isQueueableCreate(method: string, pathname: string) {
  return method === 'POST' && queueableCreatePaths.has(pathname);
}

function normalizeQueueBody(body: string) {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('This new record cannot be queued because its request data is invalid.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('This new record cannot be queued because its request data is invalid.');
  }
  return JSON.stringify(payload);
}

async function fetchWithTimeout(url: string, options: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function responseFromCache(body: string, headers: Record<string, string>) {
  return new Response(body, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': headers['content-type'] ?? 'application/json',
      'X-Gocofa-Offline-Cache': 'true',
    },
  });
}

export async function fetchWithOfflineSupport(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase();
  const token = getBearerToken(options);
  let userId: string | null = null;
  if (token) {
    try {
      userId = await getOfflineUserId();
    } catch (sessionError) {
      console.warn('Unable to identify the signed-in account for offline storage.', sessionError);
    }
  }
  const cacheOwnerId = token ? userId : 'public';
  const pathname = new URL(url).pathname;
  const queueRequest = userId && isQueueableCreate(method, pathname) &&
      typeof options.body === 'string'
    ? { userId, path: pathname, body: normalizeQueueBody(options.body) }
    : null;
  let networkState: Network.NetworkState | null = null;
  if (queueRequest) {
    try {
      networkState = await Network.getNetworkStateAsync();
    } catch (networkError) {
      console.warn('Unable to check network connectivity before saving a new record.', networkError);
    }
  }

  if (queueRequest && networkState?.isConnected === false) {
    const queued = await enqueueOfflineMutation(
      queueRequest.userId,
      queueRequest.path,
      queueRequest.body,
    );
    throw new OfflineMutationQueuedError(queued.id, queued.localRecordId);
  }

  const requestOptions = userId && method !== 'GET' && typeof options.body === 'string'
    ? {
        ...options,
        body: JSON.stringify(await remapLocalReferences(JSON.parse(options.body), userId)),
      }
    : options;

  let response: Response;
  try {
    response = await fetchWithTimeout(url, requestOptions);
  } catch (error) {
    if (method === 'GET') {
      try {
        const cached = cacheOwnerId ? await getCachedResponse(cacheOwnerId, url) : null;
        if (cached) return responseFromCache(cached.body, cached.headers);
      } catch (cacheError) {
        console.warn('Unable to read the GOCOFA offline cache.', cacheError);
      }
    }

    if (queueRequest) {
      const message = error instanceof Error && error.name === 'AbortError'
        ? 'The request timed out. Check whether the server saved this record before retrying.'
        : 'The connection failed after the request started. Check whether the server saved this record before retrying.';
      const queued = await enqueueOfflineMutation(
        queueRequest.userId,
        queueRequest.path,
        queueRequest.body,
        'needs_review',
        message,
      );
      throw new OfflineMutationQueuedError(queued.id, queued.localRecordId, message, true);
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The request timed out. Check the server before retrying.');
    }
    throw new Error(
      method === 'GET'
        ? 'No saved copy is available. Connect to the internet and try again.'
        : 'Cannot reach the GOCOFA API. This change requires an internet connection.',
    );
  }

  if (queueRequest && response.status >= 500) {
    let message = `The server returned ${response.status}; check whether it saved this record before retrying.`;
    try {
      const payload: unknown = await response.clone().json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
      ) {
        message = payload.error;
      }
    } catch {
      // The status remains enough to keep the result reviewable.
    }
    const queued = await enqueueOfflineMutation(
      queueRequest.userId,
      queueRequest.path,
      queueRequest.body,
      'needs_review',
      message,
    );
    throw new OfflineMutationQueuedError(queued.id, queued.localRecordId, message, true);
  }

  if (response.ok && method === 'GET') {
    try {
      const body = await response.clone().text();
      const headers = Object.fromEntries(response.headers.entries());
      if (cacheOwnerId) await saveCachedResponse(cacheOwnerId, url, { body, headers });
    } catch (cacheError) {
      console.warn('Unable to write the GOCOFA offline cache.', cacheError);
    }
  } else if (response.ok && method !== 'GET' && userId) {
    try {
      await invalidateCachedResponses(userId);
    } catch (cacheError) {
      console.warn('Unable to invalidate the GOCOFA offline cache.', cacheError);
    }
  }
  return response;
}

function collectOfflineImages(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectOfflineImages(item, found));
  } else if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    if (
      typeof record.secureUrl === 'string' &&
      record.secureUrl.startsWith('offline://') &&
      typeof record.publicId === 'string' &&
      record.publicId.startsWith('offline:')
    ) {
      found.add(record.publicId.slice('offline:'.length));
    }
    Object.values(record).forEach((item) => collectOfflineImages(item, found));
  }
  return found;
}

async function resolveOfflineImages(
  value: unknown,
  userId: string,
  token: string,
): Promise<unknown> {
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => resolveOfflineImages(item, userId, token)));
  }
  if (typeof value !== 'object' || value === null) return value;

  const record = value as Record<string, unknown>;
  if (
    typeof record.secureUrl === 'string' &&
    record.secureUrl.startsWith('offline://') &&
    typeof record.publicId === 'string'
  ) {
    const imageId = record.publicId.slice('offline:'.length);
    const image = await getOfflineImage(userId, imageId);
    if (!image) throw new Error('An offline photo is missing from this device.');
    const uploaded = await uploadOfflineImage(token, image);
    return { ...record, secureUrl: uploaded.secureUrl, publicId: uploaded.publicId };
  }

  const entries = await Promise.all(
    Object.entries(record).map(async ([key, item]) => [
      key,
      await resolveOfflineImages(item, userId, token),
    ] as const),
  );
  return Object.fromEntries(entries);
}

async function remapLocalReferences(value: unknown, userId: string): Promise<unknown> {
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => remapLocalReferences(item, userId)));
  }
  if (typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value)) {
    return (await getOfflineIdMapping(userId, value)) ?? value;
  }
  if (typeof value !== 'object' || value === null) return value;
  const entries = await Promise.all(
    Object.entries(value as Record<string, unknown>).map(async ([key, item]) => [
      key,
      await remapLocalReferences(item, userId),
    ] as const),
  );
  return Object.fromEntries(entries);
}

function getCreatedRecordId(path: string, payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;
  const key = path === '/api/farmers'
    ? 'farmer'
    : path === '/api/farms'
      ? 'farm'
      : path === '/api/cocoa-purchases'
        ? 'purchase'
        : path === '/api/products'
          ? 'product'
          : path === '/api/marketplace/orders'
            ? 'order'
            : null;
  const record = (payload as Record<string, unknown>)[key ?? ''];
  return typeof record === 'object' &&
    record !== null &&
    !Array.isArray(record) &&
    typeof (record as Record<string, unknown>).id === 'string'
    ? (record as Record<string, unknown>).id as string
    : null;
}

async function syncOneMutation(
  token: string,
  userId: string,
  mutation: OfflineMutation,
) {
  const imageIds = collectOfflineImages(JSON.parse(mutation.body));
  const remapped = await remapLocalReferences(JSON.parse(mutation.body), userId);
  const body = await resolveOfflineImages(remapped, userId, token);
  const response = await fetchWithTimeout(`${getApiBaseUrl()}${mutation.path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `The server rejected this saved record (${response.status}).`;
    try {
      const result: unknown = await response.json();
      if (
        typeof result === 'object' &&
        result !== null &&
        'error' in result &&
        typeof result.error === 'string'
      ) {
        message = result.error;
      }
    } catch {
      // The response body is optional; the status still identifies the failure.
    }
    await setOfflineMutationReview(userId, mutation.id, message);
    return false;
  }

  const payload: unknown = await response.json();
  const serverId = getCreatedRecordId(mutation.path, payload);
  if (serverId) await setOfflineIdMapping(userId, mutation.localRecordId, serverId);
  await deleteOfflineMutation(userId, mutation.id);
  try {
    await invalidateCachedResponses(userId);
  } catch (cacheError) {
    console.warn('Unable to invalidate the GOCOFA offline cache after sync.', cacheError);
  }
  for (const imageId of imageIds) {
    try {
      const image = await getOfflineImage(userId, imageId);
      if (image) deleteOfflineImageFile(image);
      await deleteOfflineImage(userId, imageId);
    } catch (cleanupError) {
      console.warn('Unable to clean up a synced offline image.', cleanupError);
    }
  }
  return true;
}

export async function discardOfflineMutation(userId: string, mutationId: string) {
  const mutation = (await getOfflineMutations(userId)).find((item) => item.id === mutationId);
  if (mutation) {
    try {
      const imageIds = collectOfflineImages(JSON.parse(mutation.body));
      for (const imageId of imageIds) {
        const image = await getOfflineImage(userId, imageId);
        if (image) deleteOfflineImageFile(image);
        await deleteOfflineImage(userId, imageId);
      }
    } catch (cleanupError) {
      console.warn('Unable to clean up images for a discarded offline record.', cleanupError);
    }
  }
  await deleteOfflineMutation(userId, mutationId);
}

export async function syncOfflineMutations(token: string, userId: string) {
  if (syncingUsers.has(userId)) return 0;
  syncingUsers.add(userId);
  let synced = 0;
  try {
    const mutations = await getOfflineMutations(userId);
    for (const mutation of mutations) {
      if (mutation.status !== 'pending') break;
      try {
        if (await syncOneMutation(token, userId, mutation)) {
          synced += 1;
        } else {
          break;
        }
      } catch (error) {
        const message = error instanceof Error
          ? error.message
          : 'Sync outcome is unknown. Check the server before retrying this record.';
        await setOfflineMutationReview(userId, mutation.id, message);
        break;
      }
    }
  } finally {
    syncingUsers.delete(userId);
  }
  return synced;
}

export async function retryOfflineMutation(
  token: string,
  userId: string,
  mutationId: string,
) {
  if (syncingUsers.has(userId)) {
    throw new Error('A sync is already running. Wait for it to finish before retrying.');
  }
  syncingUsers.add(userId);
  let mutation: OfflineMutation | undefined;
  try {
    await resetOfflineMutationForRetry(userId, mutationId);
    mutation = (await getOfflineMutations(userId)).find((item) => item.id === mutationId);
    if (!mutation) throw new Error('This offline record is no longer on the device.');
    const synced = await syncOneMutation(token, userId, mutation);
    syncingUsers.delete(userId);
    if (synced) await syncOfflineMutations(token, userId);
    return synced;
  } catch (error) {
    if (mutation) {
      await setOfflineMutationReview(
        userId,
        mutation.id,
        error instanceof Error
          ? error.message
          : 'Sync outcome is unknown. Check the server before retrying this record.',
      );
    }
    throw error;
  } finally {
    syncingUsers.delete(userId);
  }
}
