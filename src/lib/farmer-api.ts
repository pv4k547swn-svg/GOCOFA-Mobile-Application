import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport, OfflineMutationQueuedError } from './offline-client';

export type FarmerProvince = {
  id: number;
  name: string;
};

export type FarmerChiefdom = {
  id: number;
  provinceId: number;
  name: string;
};

export type FarmerRecord = {
  id: string;
  fullName: string;
  phoneNumber: string;
  provinceId: number;
  provinceName: string;
  district: string | null;
  chiefdomId: number;
  chiefdomName: string;
  community: string;
  profilePhotoUrl: string;
  profilePhotoPublicId: string;
  cooperativeName: string;
  createdAt: string;
  updatedAt: string;
  verificationStatus: FarmerVerificationStatus;
  rejectionReason: string | null;
};

export type FarmerVerificationStatus = 'pending' | 'verified' | 'rejected';

export type CreateFarmerInput = {
  fullName: string;
  phoneNumber: string;
  provinceId: number;
  chiefdomId: number;
  district: string;
  community: string;
  profilePhotoUrl: string;
  profilePhotoPublicId: string;
  cooperativeName: string;
};

export function createLocalFarmerRecord(
  id: string,
  input: CreateFarmerInput,
  provinceName: string,
  chiefdomName: string,
): FarmerRecord {
  const timestamp = new Date().toISOString();
  return {
    id,
    fullName: input.fullName,
    phoneNumber: input.phoneNumber,
    provinceId: input.provinceId,
    provinceName,
    district: input.district,
    chiefdomId: input.chiefdomId,
    chiefdomName,
    community: input.community,
    profilePhotoUrl: '',
    profilePhotoPublicId: input.profilePhotoPublicId,
    cooperativeName: input.cooperativeName,
    createdAt: timestamp,
    updatedAt: timestamp,
    verificationStatus: 'pending',
    rejectionReason: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFarmerVerificationStatus(value: unknown): value is FarmerVerificationStatus {
  return value === 'pending' || value === 'verified' || value === 'rejected';
}

async function requestFarmerJson(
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
      : 'The farmer request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

function parseProvince(value: unknown): FarmerProvince {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isSafeInteger(value.id) ||
    value.id < 1 ||
    typeof value.name !== 'string'
  ) {
    throw new Error('The server returned an invalid province.');
  }
  return { id: value.id, name: value.name };
}

function parseChiefdom(value: unknown): FarmerChiefdom {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isSafeInteger(value.id) ||
    value.id < 1 ||
    typeof value.provinceId !== 'number' ||
    !Number.isSafeInteger(value.provinceId) ||
    value.provinceId < 1 ||
    typeof value.name !== 'string'
  ) {
    throw new Error('The server returned an invalid chiefdom.');
  }
  return { id: value.id, provinceId: value.provinceId, name: value.name };
}

function parseFarmer(value: unknown): FarmerRecord {
  const district = isRecord(value) ? value.district ?? null : undefined;
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.fullName !== 'string' ||
    typeof value.phoneNumber !== 'string' ||
    typeof value.provinceId !== 'number' ||
    typeof value.provinceName !== 'string' ||
    !(typeof district === 'string' || district === null) ||
    typeof value.chiefdomId !== 'number' ||
    typeof value.chiefdomName !== 'string' ||
    typeof value.community !== 'string' ||
    typeof value.profilePhotoUrl !== 'string' ||
    typeof value.profilePhotoPublicId !== 'string' ||
    typeof value.cooperativeName !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string' ||
    !isFarmerVerificationStatus(value.verificationStatus) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null)
  ) {
    throw new Error('The server returned an invalid farmer record.');
  }
  return {
    id: value.id,
    fullName: value.fullName,
    phoneNumber: value.phoneNumber,
    provinceId: value.provinceId,
    provinceName: value.provinceName,
    district,
    chiefdomId: value.chiefdomId,
    chiefdomName: value.chiefdomName,
    community: value.community,
    profilePhotoUrl: value.profilePhotoUrl,
    profilePhotoPublicId: value.profilePhotoPublicId,
    cooperativeName: value.cooperativeName,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    verificationStatus: value.verificationStatus,
    rejectionReason: value.rejectionReason,
  };
}

export async function getFarmerProvinces(token: string): Promise<FarmerProvince[]> {
  const payload = await requestFarmerJson(token, '/api/farmers/provinces');
  if (!isRecord(payload) || !Array.isArray(payload.provinces)) {
    throw new Error('The server returned an invalid provinces response.');
  }
  return payload.provinces.map(parseProvince);
}

export async function getFarmerChiefdoms(
  token: string,
  provinceId: number,
): Promise<FarmerChiefdom[]> {
  const payload = await requestFarmerJson(
    token,
    `/api/farmers/provinces/${encodeURIComponent(provinceId)}/chiefdoms`,
  );
  if (!isRecord(payload) || !Array.isArray(payload.chiefdoms)) {
    throw new Error('The server returned an invalid chiefdoms response.');
  }
  const chiefdoms = payload.chiefdoms.map(parseChiefdom);
  if (chiefdoms.some((chiefdom) => chiefdom.provinceId !== provinceId)) {
    throw new Error('The server returned chiefdoms for a different province.');
  }
  return chiefdoms;
}

export async function getFarmers(token: string): Promise<FarmerRecord[]> {
  const payload = await requestFarmerJson(token, '/api/farmers');
  if (!isRecord(payload) || !Array.isArray(payload.farmers)) {
    throw new Error('The server returned an invalid farmers response.');
  }
  return payload.farmers.map(parseFarmer);
}

export async function createFarmer(
  token: string,
  input: CreateFarmerInput,
): Promise<FarmerRecord> {
  const payload = await requestFarmerJson(token, '/api/farmers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.farmer)) {
    throw new Error('The server returned an invalid farmer creation response.');
  }
  return parseFarmer(payload.farmer);
}

export async function updateFarmer(
  token: string,
  farmerId: string,
  input: CreateFarmerInput,
): Promise<FarmerRecord> {
  const payload = await requestFarmerJson(token, `/api/farmers/${encodeURIComponent(farmerId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.farmer)) {
    throw new Error('The server returned an invalid farmer update response.');
  }
  return parseFarmer(payload.farmer);
}

export async function deleteFarmer(token: string, farmerId: string): Promise<void> {
  const payload = await requestFarmerJson(token, `/api/farmers/${encodeURIComponent(farmerId)}`, {
    method: 'DELETE',
  });
  if (!isRecord(payload) || payload.deletedFarmerId !== farmerId) {
    throw new Error('The server returned an invalid farmer deletion response.');
  }
}

export async function updateFarmerVerification(
  token: string,
  farmerId: string,
  status: Exclude<FarmerVerificationStatus, 'pending'>,
  rejectionReason?: string,
): Promise<FarmerRecord> {
  const payload = await requestFarmerJson(token, `/api/farmers/${encodeURIComponent(farmerId)}/review`, {
    method: 'PUT',
    body: JSON.stringify({ status, rejectionReason }),
  });
  if (!isRecord(payload) || !isRecord(payload.farmer)) {
    throw new Error('The server returned an invalid farmer review response.');
  }
  return parseFarmer(payload.farmer);
}
