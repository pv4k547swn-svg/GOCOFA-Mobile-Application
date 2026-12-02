import type { ImagePickerAsset } from 'expo-image-picker';
import { fetch } from 'expo/fetch';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { getOfflineUserId, saveOfflineImage } from './offline-store';
import type { OfflineImage } from './offline-store';

export type CloudinaryImage = {
  publicId: string;
  secureUrl: string;
  width: number;
  height: number;
  format: string;
};

export type ImageUploadScope = 'farmer' | 'farm' | 'purchase' | 'product' | 'profile';
const imageUploadTimeoutMs = 12_000;

export function getCloudinaryImageUrl(secureUrl: string, width: number) {
  const uploadPath = '/image/upload/';
  const uploadPathIndex = secureUrl.indexOf(uploadPath);
  if (!Number.isSafeInteger(width) || width < 1) {
    throw new RangeError('Image width must be a positive integer.');
  }
  if (!secureUrl.startsWith('https://res.cloudinary.com/') || uploadPathIndex === -1) {
    return secureUrl;
  }

  const assetPathStart = uploadPathIndex + uploadPath.length;
  const assetPath = secureUrl.slice(assetPathStart);
  const firstPathSegment = assetPath.split('/')[0] ?? '';
  if (
    firstPathSegment.includes(',') ||
    /^(?:a|b|c|dpr|e|f|fl|h|q|r|t|w|x|y|z)_/.test(firstPathSegment)
  ) {
    return secureUrl;
  }

  return `${secureUrl.slice(0, assetPathStart)}f_auto,q_auto,w_${width},c_limit/${assetPath}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getUploadPath(scope: ImageUploadScope) {
  return scope === 'profile'
    ? '/api/media/profile/upload'
    : scope === 'farm'
      ? '/api/media/farms/upload'
      : scope === 'purchase'
        ? '/api/media/purchases/upload'
        : scope === 'product'
          ? '/api/media/products/upload'
          : '/api/media/upload';
}

async function postImage(
  token: string,
  file: Blob,
  fileName: string,
  scope: ImageUploadScope,
): Promise<CloudinaryImage> {
  const apiUrl = getApiBaseUrl();
  const formData = new FormData();
  formData.append('file', file, fileName);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), imageUploadTimeoutMs);
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${getUploadPath(scope)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
      signal: controller.signal,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The image upload request to the Gocofa API at ${apiUrl} failed${reason ? `: ${reason}` : '.'}`,
    );
  } finally {
    clearTimeout(timeout);
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The image upload could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  if (
    !isRecord(payload) ||
    typeof payload.public_id !== 'string' ||
    typeof payload.secure_url !== 'string' ||
    typeof payload.width !== 'number' ||
    typeof payload.height !== 'number' ||
    typeof payload.format !== 'string'
  ) {
    throw new Error('Cloudinary returned an invalid image response.');
  }

  return {
    publicId: payload.public_id,
    secureUrl: payload.secure_url,
    width: payload.width,
    height: payload.height,
    format: payload.format,
  };
}

async function stageOfflineImage(
  asset: ImagePickerAsset,
  scope: Exclude<ImageUploadScope, 'profile'>,
  originalError: unknown,
): Promise<CloudinaryImage> {
  if (Platform.OS === 'web') {
    throw originalError;
  }
  const userId = await getOfflineUserId();
  if (!userId) throw originalError;

  const mimeType = asset.mimeType ?? 'image/jpeg';
  const extension = mimeType.split('/')[1] ?? 'jpg';
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const fileName = asset.fileName ?? `gocofa-${id}.${extension}`;
  const directory = new Directory(Paths.document, 'gocofa-offline-media');
  directory.create({ intermediates: true, idempotent: true });
  const source = new File(asset.uri);
  const destination = new File(directory, `${id}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
  await source.copy(destination);

  const image: OfflineImage = {
    id,
    userId,
    uri: destination.uri,
    fileName,
    mimeType,
    scope,
  };
  await saveOfflineImage(image);
  return {
    publicId: `offline:${id}`,
    secureUrl: `offline://${id}`,
    width: asset.width,
    height: asset.height,
    format: extension,
  };
}

export async function uploadImage(
  token: string,
  asset: ImagePickerAsset,
  scope: ImageUploadScope = 'farmer',
): Promise<CloudinaryImage> {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const name = asset.fileName ?? `gocofa-${Date.now()}.${mimeType.split('/')[1] ?? 'jpg'}`;
  try {
    return await postImage(token, asset.file ?? new File(asset.uri), name, scope);
  } catch (error) {
    if (
      !(error instanceof AuthApiError) &&
      scope !== 'profile' &&
      error instanceof Error &&
      error.message.includes('image upload request')
    ) {
      return stageOfflineImage(asset, scope, error);
    }
    throw error;
  }
}

export async function uploadOfflineImage(
  token: string,
  image: OfflineImage,
): Promise<CloudinaryImage> {
  const file = new File(image.uri);
  return postImage(token, file, image.fileName, image.scope);
}

export function deleteOfflineImageFile(image: OfflineImage) {
  if (Platform.OS === 'web') return;
  const file = new File(image.uri);
  if (file.exists) file.delete();
}
