import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport, OfflineMutationQueuedError } from './offline-client';

export type GpsPoint = {
  latitude: number;
  longitude: number;
};

export type FarmPhoto = {
  id?: string;
  secureUrl: string;
  publicId: string;
  createdAt?: string;
  updatedAt?: string;
};

export type FarmVerificationStatus = 'pending' | 'verified' | 'rejected';

export type FarmRecord = {
  id: string;
  farmCode: string;
  farmerId: string;
  farmerName: string;
  latitude: number;
  longitude: number;
  boundary: GpsPoint[];
  areaHectares: number;
  verificationStatus: FarmVerificationStatus;
  rejectionReason: string | null;
  photos: FarmPhoto[];
  createdAt: string;
  updatedAt: string;
};

export type FarmInput = {
  farmerId: string;
  latitude: number;
  longitude: number;
  boundary: GpsPoint[];
  photos: FarmPhoto[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function requestFarmJson(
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
    if (error instanceof OfflineMutationQueuedError) throw error;
    throw error instanceof Error
      ? error
      : new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The farm request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

function parsePoint(value: unknown): GpsPoint {
  if (
    !isRecord(value) ||
    typeof value.latitude !== 'number' ||
    !Number.isFinite(value.latitude) ||
    typeof value.longitude !== 'number' ||
    !Number.isFinite(value.longitude)
  ) {
    throw new Error('The server returned an invalid farm boundary.');
  }
  return { latitude: value.latitude, longitude: value.longitude };
}

function parsePhoto(value: unknown): FarmPhoto {
  if (
    !isRecord(value) ||
    typeof value.secureUrl !== 'string' ||
    typeof value.publicId !== 'string'
  ) {
    throw new Error('The server returned an invalid farm photo.');
  }
  return {
    ...(typeof value.id === 'string' ? { id: value.id } : {}),
    secureUrl: value.secureUrl,
    publicId: value.publicId,
    ...(typeof value.createdAt === 'string' ? { createdAt: value.createdAt } : {}),
    ...(typeof value.updatedAt === 'string' ? { updatedAt: value.updatedAt } : {}),
  };
}

function isFarmVerificationStatus(value: unknown): value is FarmVerificationStatus {
  return value === 'pending' || value === 'verified' || value === 'rejected';
}

function parseFarm(value: unknown): FarmRecord {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.farmCode !== 'string' ||
    typeof value.farmerId !== 'string' ||
    typeof value.farmerName !== 'string' ||
    typeof value.latitude !== 'number' ||
    !Number.isFinite(value.latitude) ||
    typeof value.longitude !== 'number' ||
    !Number.isFinite(value.longitude) ||
    !Array.isArray(value.boundary) ||
    typeof value.areaHectares !== 'number' ||
    !Number.isFinite(value.areaHectares) ||
    !isFarmVerificationStatus(value.verificationStatus) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null) ||
    !Array.isArray(value.photos) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid farm record.');
  }
  return {
    id: value.id,
    farmCode: value.farmCode,
    farmerId: value.farmerId,
    farmerName: value.farmerName,
    latitude: value.latitude,
    longitude: value.longitude,
    boundary: value.boundary.map(parsePoint),
    areaHectares: value.areaHectares,
    verificationStatus: value.verificationStatus,
    rejectionReason: value.rejectionReason,
    photos: value.photos.map(parsePhoto),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseFarmResponse(payload: unknown, key: 'farm'): FarmRecord;
function parseFarmResponse(payload: unknown, key: 'farms'): FarmRecord[];
function parseFarmResponse(payload: unknown, key: 'farm' | 'farms') {
  if (!isRecord(payload)) {
    throw new Error('The server returned an invalid farm response.');
  }
  if (key === 'farm') {
    if (!isRecord(payload.farm)) {
      throw new Error('The server returned an invalid farm response.');
    }
    return parseFarm(payload.farm);
  }
  if (!Array.isArray(payload.farms)) {
    throw new Error('The server returned an invalid farms response.');
  }
  return payload.farms.map(parseFarm);
}

export async function getFarms(token: string): Promise<FarmRecord[]> {
  return parseFarmResponse(await requestFarmJson(token, '/api/farms'), 'farms');
}

export async function createFarm(token: string, input: FarmInput): Promise<FarmRecord> {
  return parseFarmResponse(await requestFarmJson(token, '/api/farms', {
    method: 'POST',
    body: JSON.stringify(input),
  }), 'farm');
}

export async function updateFarm(
  token: string,
  farmId: string,
  input: FarmInput,
): Promise<FarmRecord> {
  return parseFarmResponse(await requestFarmJson(token, `/api/farms/${encodeURIComponent(farmId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  }), 'farm');
}

export async function deleteFarm(token: string, farmId: string): Promise<void> {
  const payload = await requestFarmJson(token, `/api/farms/${encodeURIComponent(farmId)}`, {
    method: 'DELETE',
  });
  if (!isRecord(payload) || payload.deletedFarmId !== farmId) {
    throw new Error('The server returned an invalid farm deletion response.');
  }
}

export async function updateFarmVerification(
  token: string,
  farmId: string,
  status: Exclude<FarmVerificationStatus, 'pending'>,
  rejectionReason?: string,
): Promise<FarmRecord> {
  return parseFarmResponse(await requestFarmJson(
    token,
    `/api/farms/${encodeURIComponent(farmId)}/review`,
    {
      method: 'PUT',
      body: JSON.stringify({ status, rejectionReason }),
    },
  ), 'farm');
}
