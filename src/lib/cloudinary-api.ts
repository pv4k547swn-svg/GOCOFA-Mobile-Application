import type { ImagePickerAsset } from 'expo-image-picker';
import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';

import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';

export type CloudinaryImage = {
  publicId: string;
  secureUrl: string;
  width: number;
  height: number;
  format: string;
};

export type ImageUploadScope = 'farmer' | 'farm' | 'purchase' | 'product' | 'profile';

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

export async function uploadImage(
  token: string,
  asset: ImagePickerAsset,
  scope: ImageUploadScope = 'farmer',
): Promise<CloudinaryImage> {
  const apiUrl = getApiBaseUrl();
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const name = asset.fileName ?? `gocofa-${Date.now()}.${mimeType.split('/')[1] ?? 'jpg'}`;
  const formData = new FormData();
  formData.append('file', asset.file ?? new File(asset.uri), name);
  let response: Response;
  try {
    const uploadPath = scope === 'profile'
      ? '/api/media/profile/upload'
      : scope === 'farm'
        ? '/api/media/farms/upload'
        : scope === 'purchase'
        ? '/api/media/purchases/upload'
        : scope === 'product'
          ? '/api/media/products/upload'
          : '/api/media/upload';
    response = await fetch(`${apiUrl}${uploadPath}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The image upload request to the Gocofa API at ${apiUrl} failed${reason ? `: ${reason}` : '.'}`,
    );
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
