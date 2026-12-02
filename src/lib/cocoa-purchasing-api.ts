import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport, OfflineMutationQueuedError } from './offline-client';

export type CocoaPurchaseStatus = 'pending' | 'verified' | 'rejected';
export type CocoaPaymentMethod = 'cash' | 'mobile_money' | 'bank';
export type CocoaMobileMoneyProvider = 'africell' | 'orange';
export type CocoaPaymentProof = Pick<CocoaPurchasePhoto, 'secureUrl' | 'publicId'>;

export type CocoaPurchasePhoto = {
  id?: string;
  secureUrl: string;
  publicId: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CocoaPurchase = {
  id: string;
  transactionId: string;
  farmerId: string;
  farmerName: string;
  farmId: string | null;
  farmCode: string | null;
  costPerKg: number;
  quantityKg: number;
  totalCost: number;
  latitude: number | null;
  longitude: number | null;
  locationCapturedAt: string | null;
  paymentMethod: CocoaPaymentMethod | null;
  paymentProvider: CocoaMobileMoneyProvider | null;
  paymentProof: CocoaPaymentProof | null;
  receiptNumber: string | null;
  purchasedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  verificationStatus: CocoaPurchaseStatus;
  rejectionReason: string | null;
  photos: CocoaPurchasePhoto[];
  createdAt: string;
  updatedAt: string;
};

export type CocoaPurchaseInput = {
  farmerId: string;
  farmId: string | null;
  costPerKg: string;
  quantityKg: string;
  latitude: number | null;
  longitude: number | null;
  locationCapturedAt: string | null;
  paymentMethod: CocoaPaymentMethod;
  paymentProvider: CocoaMobileMoneyProvider | null;
  paymentProof: CocoaPaymentProof | null;
  photos: Pick<CocoaPurchasePhoto, 'secureUrl' | 'publicId'>[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPurchaseStatus(value: unknown): value is CocoaPurchaseStatus {
  return value === 'pending' || value === 'verified' || value === 'rejected';
}

function isCocoaPaymentMethod(value: unknown): value is CocoaPaymentMethod {
  return value === 'cash' || value === 'mobile_money' || value === 'bank';
}

function isMobileMoneyProvider(value: unknown): value is CocoaMobileMoneyProvider {
  return value === 'africell' || value === 'orange';
}

async function requestPurchaseJson(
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
      : 'The cocoa purchase request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

function parsePurchasePhoto(value: unknown): CocoaPurchasePhoto {
  if (
    !isRecord(value) ||
    typeof value.secureUrl !== 'string' ||
    typeof value.publicId !== 'string'
  ) {
    throw new Error('The server returned an invalid cocoa purchase photo.');
  }
  return {
    ...(typeof value.id === 'string' ? { id: value.id } : {}),
    secureUrl: value.secureUrl,
    publicId: value.publicId,
    ...(typeof value.createdAt === 'string' ? { createdAt: value.createdAt } : {}),
    ...(typeof value.updatedAt === 'string' ? { updatedAt: value.updatedAt } : {}),
  };
}

function parsePurchase(value: unknown): CocoaPurchase {
  const isRecordValue = isRecord(value);
  const hasGpsLocation = isRecordValue && (
    (
      typeof value.latitude === 'number' &&
      Number.isFinite(value.latitude) &&
      typeof value.longitude === 'number' &&
      Number.isFinite(value.longitude) &&
      typeof value.locationCapturedAt === 'string'
    ) ||
    (value.latitude === null && value.longitude === null && value.locationCapturedAt === null)
  );
  const hasPaymentFields = isRecordValue && (
    (value.paymentMethod === null || isCocoaPaymentMethod(value.paymentMethod)) &&
    (value.paymentProvider === null || isMobileMoneyProvider(value.paymentProvider)) &&
    (
      value.paymentProof === null ||
      (
        isRecord(value.paymentProof) &&
        typeof value.paymentProof.secureUrl === 'string' &&
        typeof value.paymentProof.publicId === 'string'
      )
    ) &&
    (typeof value.receiptNumber === 'string' || value.receiptNumber === null)
  );
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.transactionId !== 'string' ||
    typeof value.farmerId !== 'string' ||
    typeof value.farmerName !== 'string' ||
    !(typeof value.farmId === 'string' || value.farmId === null) ||
    !(typeof value.farmCode === 'string' || value.farmCode === null) ||
    !hasPaymentFields ||
    typeof value.costPerKg !== 'number' ||
    !Number.isFinite(value.costPerKg) ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.totalCost !== 'number' ||
    !Number.isFinite(value.totalCost) ||
    !hasGpsLocation ||
    !(typeof value.purchasedBy === 'string' || value.purchasedBy === null) ||
    !(typeof value.reviewedBy === 'string' || value.reviewedBy === null) ||
    !(typeof value.reviewedAt === 'string' || value.reviewedAt === null) ||
    !isPurchaseStatus(value.verificationStatus) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null) ||
    !Array.isArray(value.photos) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid cocoa purchase record.');
  }

  return {
    id: value.id,
    transactionId: value.transactionId,
    farmerId: value.farmerId,
    farmerName: value.farmerName,
    farmId: value.farmId,
    farmCode: value.farmCode,
    costPerKg: value.costPerKg,
    quantityKg: value.quantityKg,
    totalCost: value.totalCost,
    latitude: typeof value.latitude === 'number' ? value.latitude : null,
    longitude: typeof value.longitude === 'number' ? value.longitude : null,
    locationCapturedAt: typeof value.locationCapturedAt === 'string'
      ? value.locationCapturedAt
      : null,
    paymentMethod: isCocoaPaymentMethod(value.paymentMethod) ? value.paymentMethod : null,
    paymentProvider: isMobileMoneyProvider(value.paymentProvider) ? value.paymentProvider : null,
    paymentProof: isRecord(value.paymentProof)
      ? parsePurchasePhoto(value.paymentProof)
      : null,
    receiptNumber: typeof value.receiptNumber === 'string' ? value.receiptNumber : null,
    purchasedBy: value.purchasedBy,
    reviewedBy: value.reviewedBy,
    reviewedAt: value.reviewedAt,
    verificationStatus: value.verificationStatus,
    rejectionReason: value.rejectionReason,
    photos: value.photos.map(parsePurchasePhoto),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseSinglePurchase(payload: unknown): CocoaPurchase {
  if (!isRecord(payload) || !isRecord(payload.purchase)) {
    throw new Error('The server returned an invalid cocoa purchase response.');
  }
  return parsePurchase(payload.purchase);
}

export async function getCocoaPurchases(token: string): Promise<CocoaPurchase[]> {
  const payload = await requestPurchaseJson(token, '/api/cocoa-purchases');
  if (!isRecord(payload) || !Array.isArray(payload.purchases)) {
    throw new Error('The server returned an invalid cocoa purchases response.');
  }
  return payload.purchases.map(parsePurchase);
}

export async function createCocoaPurchase(
  token: string,
  input: CocoaPurchaseInput,
): Promise<CocoaPurchase> {
  return parseSinglePurchase(await requestPurchaseJson(token, '/api/cocoa-purchases', {
    method: 'POST',
    body: JSON.stringify(input),
  }));
}

export async function updateCocoaPurchase(
  token: string,
  purchaseId: string,
  input: CocoaPurchaseInput,
): Promise<CocoaPurchase> {
  return parseSinglePurchase(await requestPurchaseJson(
    token,
    `/api/cocoa-purchases/${encodeURIComponent(purchaseId)}`,
    { method: 'PUT', body: JSON.stringify(input) },
  ));
}

export async function updateCocoaPurchaseVerification(
  token: string,
  purchaseId: string,
  status: Exclude<CocoaPurchaseStatus, 'pending'>,
  rejectionReason?: string,
): Promise<CocoaPurchase> {
  return parseSinglePurchase(await requestPurchaseJson(
    token,
    `/api/cocoa-purchases/${encodeURIComponent(purchaseId)}/review`,
    {
      method: 'PUT',
      body: JSON.stringify({ status, rejectionReason }),
    },
  ));
}

export async function deleteCocoaPurchase(token: string, purchaseId: string): Promise<void> {
  const payload = await requestPurchaseJson(
    token,
    `/api/cocoa-purchases/${encodeURIComponent(purchaseId)}`,
    { method: 'DELETE' },
  );
  if (!isRecord(payload) || payload.deletedPurchaseId !== purchaseId) {
    throw new Error('The server returned an invalid cocoa purchase deletion response.');
  }
}
