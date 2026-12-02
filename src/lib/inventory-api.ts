import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport } from './offline-client';
import type {
  CocoaMobileMoneyProvider,
  CocoaPaymentMethod,
  CocoaPaymentProof,
  CocoaPurchasePhoto,
} from './cocoa-purchasing-api';

export type InventoryReceipt = {
  id: string;
  purchaseId: string;
  receivedBy: string | null;
  receivedAt: string;
  receiptNumber: string;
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
  photos: CocoaPurchasePhoto[];
  createdAt: string;
  updatedAt: string;
};

export type InventorySummary = {
  receipts: InventoryReceipt[];
  totalQuantityKg: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function getInventoryReceipts(token: string): Promise<InventorySummary> {
  const apiUrl = getApiBaseUrl();

  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}/api/inventory`, {
      headers: { Authorization: `Bearer ${token}` },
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
      : 'Inventory could not be loaded.';
    throw new AuthApiError(message, response.status);
  }
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.receipts) ||
    typeof payload.totalQuantityKg !== 'number' ||
    !Number.isFinite(payload.totalQuantityKg)
  ) {
    throw new Error('The server returned an invalid inventory response.');
  }

  const receipts = payload.receipts.map((value): InventoryReceipt => {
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
    const hasPaymentFields = isRecordValue &&
      (value.paymentMethod === null || isCocoaPaymentMethod(value.paymentMethod)) &&
      (value.paymentProvider === null || isMobileMoneyProvider(value.paymentProvider)) &&
      (
        value.paymentProof === null ||
        (
          isRecord(value.paymentProof) &&
          typeof value.paymentProof.secureUrl === 'string' &&
          typeof value.paymentProof.publicId === 'string'
        )
      );
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.purchaseId !== 'string' ||
      !(typeof value.receivedBy === 'string' || value.receivedBy === null) ||
      typeof value.receivedAt !== 'string' ||
      typeof value.receiptNumber !== 'string' ||
      typeof value.transactionId !== 'string' ||
      typeof value.farmerId !== 'string' ||
      typeof value.farmerName !== 'string' ||
      !(typeof value.farmId === 'string' || value.farmId === null) ||
      !(typeof value.farmCode === 'string' || value.farmCode === null) ||
      typeof value.costPerKg !== 'number' ||
      !Number.isFinite(value.costPerKg) ||
      typeof value.quantityKg !== 'number' ||
      !Number.isFinite(value.quantityKg) ||
      typeof value.totalCost !== 'number' ||
      !Number.isFinite(value.totalCost) ||
      !hasGpsLocation ||
      !hasPaymentFields ||
      !Array.isArray(value.photos) ||
      typeof value.createdAt !== 'string' ||
      typeof value.updatedAt !== 'string'
    ) {
      throw new Error('The server returned an invalid inventory receipt.');
    }

    return {
      id: value.id,
      purchaseId: value.purchaseId,
      receivedBy: value.receivedBy,
      receivedAt: value.receivedAt,
      receiptNumber: value.receiptNumber,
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
      paymentProvider: isMobileMoneyProvider(value.paymentProvider)
        ? value.paymentProvider
        : null,
      paymentProof: parsePaymentProof(value.paymentProof),
      photos: value.photos.map((photo) => {
        if (
          !isRecord(photo) ||
          typeof photo.secureUrl !== 'string' ||
          typeof photo.publicId !== 'string' ||
          typeof photo.createdAt !== 'string' ||
          typeof photo.updatedAt !== 'string'
        ) {
          throw new Error('The server returned an invalid inventory photo.');
        }
        return {
          ...(typeof photo.id === 'string' ? { id: photo.id } : {}),
          secureUrl: photo.secureUrl,
          publicId: photo.publicId,
          createdAt: photo.createdAt,
          updatedAt: photo.updatedAt,
        };
      }),
      createdAt: value.createdAt,
      updatedAt: value.updatedAt,
    };
  });

  return { receipts, totalQuantityKg: payload.totalQuantityKg };
}

function isCocoaPaymentMethod(value: unknown): value is CocoaPaymentMethod {
  return value === 'cash' || value === 'mobile_money' || value === 'bank';
}

function isMobileMoneyProvider(value: unknown): value is CocoaMobileMoneyProvider {
  return value === 'africell' || value === 'orange';
}

function parsePaymentProof(value: unknown): CocoaPaymentProof | null {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    typeof value.secureUrl !== 'string' ||
    typeof value.publicId !== 'string'
  ) {
    throw new Error('The server returned an invalid payment proof.');
  }
  return { secureUrl: value.secureUrl, publicId: value.publicId };
}
