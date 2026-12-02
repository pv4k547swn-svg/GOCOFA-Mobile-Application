import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport, OfflineMutationQueuedError } from './offline-client';
import type { CloudinaryImage } from './cloudinary-api';

export type ProductVerificationStatus = 'pending' | 'verified' | 'rejected';

export type ProductPhoto = Pick<CloudinaryImage, 'secureUrl' | 'publicId'>;

export type ProductInventorySource = {
  receiptId: string;
  receiptNumber: string;
  transactionId: string;
  farmerName: string;
  farmCode: string | null;
  district: string | null;
  chiefdom: string;
  community: string;
  availableQuantityKg: number;
  photo: ProductPhoto;
};

export type MarketplaceCartItem = {
  product: MarketplaceProduct;
  quantityKg: number;
};

export type MarketplaceTheme = 'dark' | 'light';

export type ProductRecord = {
  id: string;
  productCode: string;
  name: string;
  photo: ProductPhoto;
  sourceReceiptId: string | null;
  sourceReceiptNumber: string | null;
  sourceTransactionId: string | null;
  originDistrict: string | null;
  originChiefdom: string | null;
  originCommunity: string | null;
  quantityKg: number;
  pricePerKg: number;
  available: boolean;
  sourceAvailableQuantityKg: number | null;
  verificationStatus: ProductVerificationStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketplaceProduct = Pick<
  ProductRecord,
  | 'productCode'
  | 'name'
  | 'photo'
  | 'originDistrict'
  | 'originChiefdom'
  | 'originCommunity'
  | 'quantityKg'
  | 'pricePerKg'
  | 'available'
  | 'createdAt'
>;

export type MarketplaceOrderRequest = {
  orderNumber: string;
  productCode: string;
  productName: string;
  quantityKg: number;
  pricePerKg: number;
  totalCost: number;
  status: 'pending';
  createdAt: string;
};

export type MarketplaceOrderStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export type MarketplaceOrderRecord = Omit<MarketplaceOrderRequest, 'status'> & {
  status: MarketplaceOrderStatus;
  buyerName: string;
  buyerEmail: string | null;
  buyerPhone: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
  rejectionReason: string | null;
};

export type MarketplaceOrderHistoryItem = Omit<MarketplaceOrderRecord, 'buyerName' | 'buyerEmail' | 'buyerPhone' | 'reviewedByName'> & {
  isUnread: boolean;
};

export type MarketplaceOrderHistory = {
  orders: MarketplaceOrderHistoryItem[];
  unreadCount: number;
};

export type CreateProductInput = {
  name: string;
  sourceReceiptId: string | null;
  quantityKg: string;
  pricePerKg: string;
  available: boolean;
  photo: ProductPhoto | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMarketplaceProduct(value: unknown): MarketplaceProduct {
  if (
    !isRecord(value) ||
    typeof value.productCode !== 'string' ||
    typeof value.name !== 'string' ||
    !(typeof value.originDistrict === 'string' || value.originDistrict === null) ||
    !(typeof value.originChiefdom === 'string' || value.originChiefdom === null) ||
    !(typeof value.originCommunity === 'string' || value.originCommunity === null) ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.pricePerKg !== 'number' ||
    !Number.isFinite(value.pricePerKg) ||
    typeof value.available !== 'boolean' ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error('The server returned an invalid Marketplace product.');
  }
  return {
    productCode: value.productCode,
    name: value.name,
    photo: parsePhoto(value.photo),
    originDistrict: value.originDistrict,
    originChiefdom: value.originChiefdom,
    originCommunity: value.originCommunity,
    quantityKg: value.quantityKg,
    pricePerKg: value.pricePerKg,
    available: value.available,
    createdAt: value.createdAt,
  };
}

function parseMarketplaceOrderRequest(value: unknown): MarketplaceOrderRequest {
  if (
    !isRecord(value) ||
    typeof value.orderNumber !== 'string' ||
    typeof value.productCode !== 'string' ||
    typeof value.productName !== 'string' ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.pricePerKg !== 'number' ||
    !Number.isFinite(value.pricePerKg) ||
    typeof value.totalCost !== 'number' ||
    !Number.isFinite(value.totalCost) ||
    value.status !== 'pending' ||
    typeof value.createdAt !== 'string'
  ) {
    throw new Error('The server returned an invalid Marketplace order.');
  }
  return {
    orderNumber: value.orderNumber,
    productCode: value.productCode,
    productName: value.productName,
    quantityKg: value.quantityKg,
    pricePerKg: value.pricePerKg,
    totalCost: value.totalCost,
    status: value.status,
    createdAt: value.createdAt,
  };
}

function isVerificationStatus(value: unknown): value is ProductVerificationStatus {
  return value === 'pending' || value === 'verified' || value === 'rejected';
}

function isMarketplaceOrderStatus(value: unknown): value is MarketplaceOrderStatus {
  return value === 'pending' ||
    value === 'confirmed' ||
    value === 'rejected' ||
    value === 'cancelled';
}

function parseMarketplaceOrderHistoryItem(value: unknown): MarketplaceOrderHistoryItem {
  if (
    !isRecord(value) ||
    typeof value.orderNumber !== 'string' ||
    typeof value.productCode !== 'string' ||
    typeof value.productName !== 'string' ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.pricePerKg !== 'number' ||
    !Number.isFinite(value.pricePerKg) ||
    typeof value.totalCost !== 'number' ||
    !Number.isFinite(value.totalCost) ||
    !isMarketplaceOrderStatus(value.status) ||
    typeof value.createdAt !== 'string' ||
    !(typeof value.reviewedAt === 'string' || value.reviewedAt === null) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null) ||
    typeof value.isUnread !== 'boolean'
  ) {
    throw new Error('The server returned an invalid Marketplace order history item.');
  }
  return {
    orderNumber: value.orderNumber,
    productCode: value.productCode,
    productName: value.productName,
    quantityKg: value.quantityKg,
    pricePerKg: value.pricePerKg,
    totalCost: value.totalCost,
    status: value.status,
    createdAt: value.createdAt,
    reviewedAt: value.reviewedAt,
    rejectionReason: value.rejectionReason,
    isUnread: value.isUnread,
  };
}

async function requestProductJson(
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
      : 'The product request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

function parsePhoto(value: unknown): ProductPhoto {
  if (
    !isRecord(value) ||
    typeof value.secureUrl !== 'string' ||
    typeof value.publicId !== 'string'
  ) {
    throw new Error('The server returned an invalid product photo.');
  }
  return { secureUrl: value.secureUrl, publicId: value.publicId };
}

function parseProduct(value: unknown): ProductRecord {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.productCode !== 'string' ||
    typeof value.name !== 'string' ||
    !(typeof value.sourceReceiptId === 'string' || value.sourceReceiptId === null) ||
    !(typeof value.sourceReceiptNumber === 'string' || value.sourceReceiptNumber === null) ||
    !(typeof value.sourceTransactionId === 'string' || value.sourceTransactionId === null) ||
    !(typeof value.originDistrict === 'string' || value.originDistrict === null) ||
    !(typeof value.originChiefdom === 'string' || value.originChiefdom === null) ||
    !(typeof value.originCommunity === 'string' || value.originCommunity === null) ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.pricePerKg !== 'number' ||
    !Number.isFinite(value.pricePerKg) ||
    typeof value.available !== 'boolean' ||
    !(
      typeof value.sourceAvailableQuantityKg === 'number' ||
      value.sourceAvailableQuantityKg === null
    ) ||
    !isVerificationStatus(value.verificationStatus) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null) ||
    !(typeof value.reviewedAt === 'string' || value.reviewedAt === null) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid product record.');
  }
  return {
    id: value.id,
    productCode: value.productCode,
    name: value.name,
    photo: parsePhoto(value.photo),
    sourceReceiptId: value.sourceReceiptId,
    sourceReceiptNumber: value.sourceReceiptNumber,
    sourceTransactionId: value.sourceTransactionId,
    originDistrict: value.originDistrict,
    originChiefdom: value.originChiefdom,
    originCommunity: value.originCommunity,
    quantityKg: value.quantityKg,
    pricePerKg: value.pricePerKg,
    available: value.available,
    sourceAvailableQuantityKg: value.sourceAvailableQuantityKg,
    verificationStatus: value.verificationStatus,
    rejectionReason: value.rejectionReason,
    reviewedAt: value.reviewedAt,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseMarketplaceOrderRecord(value: unknown): MarketplaceOrderRecord {
  if (
    !isRecord(value) ||
    typeof value.orderNumber !== 'string' ||
    typeof value.productCode !== 'string' ||
    typeof value.productName !== 'string' ||
    typeof value.quantityKg !== 'number' ||
    !Number.isFinite(value.quantityKg) ||
    typeof value.pricePerKg !== 'number' ||
    !Number.isFinite(value.pricePerKg) ||
    typeof value.totalCost !== 'number' ||
    !Number.isFinite(value.totalCost) ||
    !isMarketplaceOrderStatus(value.status) ||
    typeof value.buyerName !== 'string' ||
    !(typeof value.buyerEmail === 'string' || value.buyerEmail === null) ||
    !(typeof value.buyerPhone === 'string' || value.buyerPhone === null) ||
    typeof value.createdAt !== 'string' ||
    !(typeof value.reviewedAt === 'string' || value.reviewedAt === null) ||
    !(typeof value.reviewedByName === 'string' || value.reviewedByName === null) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null)
  ) {
    throw new Error('The server returned an invalid Marketplace order record.');
  }
  return {
    orderNumber: value.orderNumber,
    productCode: value.productCode,
    productName: value.productName,
    quantityKg: value.quantityKg,
    pricePerKg: value.pricePerKg,
    totalCost: value.totalCost,
    status: value.status,
    buyerName: value.buyerName,
    buyerEmail: value.buyerEmail,
    buyerPhone: value.buyerPhone,
    createdAt: value.createdAt,
    reviewedAt: value.reviewedAt,
    reviewedByName: value.reviewedByName,
    rejectionReason: value.rejectionReason,
  };
}

function parseSource(value: unknown): ProductInventorySource {
  if (
    !isRecord(value) ||
    typeof value.receiptId !== 'string' ||
    typeof value.receiptNumber !== 'string' ||
    typeof value.transactionId !== 'string' ||
    typeof value.farmerName !== 'string' ||
    !(typeof value.farmCode === 'string' || value.farmCode === null) ||
    !(typeof value.district === 'string' || value.district === null) ||
    typeof value.chiefdom !== 'string' ||
    typeof value.community !== 'string' ||
    typeof value.availableQuantityKg !== 'number' ||
    !Number.isFinite(value.availableQuantityKg) ||
    value.availableQuantityKg <= 0
  ) {
    throw new Error('The server returned an invalid inventory source.');
  }
  return {
    receiptId: value.receiptId,
    receiptNumber: value.receiptNumber,
    transactionId: value.transactionId,
    farmerName: value.farmerName,
    farmCode: value.farmCode,
    district: value.district,
    chiefdom: value.chiefdom,
    community: value.community,
    availableQuantityKg: value.availableQuantityKg,
    photo: parsePhoto(value.photo),
  };
}

export async function getProducts(token: string): Promise<ProductRecord[]> {
  const payload = await requestProductJson(token, '/api/products');
  if (!isRecord(payload) || !Array.isArray(payload.products)) {
    throw new Error('The server returned an invalid products response.');
  }
  return payload.products.map(parseProduct);
}

export async function getProductInventorySources(
  token: string,
): Promise<ProductInventorySource[]> {
  const payload = await requestProductJson(token, '/api/products/inventory-sources');
  if (!isRecord(payload) || !Array.isArray(payload.sources)) {
    throw new Error('The server returned an invalid inventory sources response.');
  }
  return payload.sources.map(parseSource);
}

export async function createProduct(
  token: string,
  input: CreateProductInput,
): Promise<ProductRecord> {
  const payload = await requestProductJson(token, '/api/products', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.product)) {
    throw new Error('The server returned an invalid product creation response.');
  }
  return parseProduct(payload.product);
}

export async function updateProductVerification(
  token: string,
  productId: string,
  status: Exclude<ProductVerificationStatus, 'pending'>,
  rejectionReason?: string,
): Promise<ProductRecord> {
  const payload = await requestProductJson(
    token,
    `/api/products/${encodeURIComponent(productId)}/review`,
    {
      method: 'PUT',
      body: JSON.stringify({ status, rejectionReason }),
    },
  );
  if (!isRecord(payload) || !isRecord(payload.product)) {
    throw new Error('The server returned an invalid product review response.');
  }
  return parseProduct(payload.product);
}

export async function updateProductAvailability(
  token: string,
  productId: string,
  available: boolean,
): Promise<ProductRecord> {
  const payload = await requestProductJson(
    token,
    `/api/products/${encodeURIComponent(productId)}/availability`,
    {
      method: 'PUT',
      body: JSON.stringify({ available }),
    },
  );
  if (!isRecord(payload) || !isRecord(payload.product)) {
    throw new Error('The server returned an invalid product availability response.');
  }
  return parseProduct(payload.product);
}

export async function getMarketplaceProducts(): Promise<MarketplaceProduct[]> {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}/api/marketplace/products`);
  } catch (error) {
    throw error instanceof Error
      ? error
      : new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }
  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The Marketplace catalogue could not be loaded.';
    throw new Error(message);
  }
  if (!isRecord(payload) || !Array.isArray(payload.products)) {
    throw new Error('The server returned an invalid Marketplace response.');
  }
  return payload.products.map(parseMarketplaceProduct);
}

export async function createMarketplaceOrder(
  token: string,
  productCode: string,
  quantityKg: number,
): Promise<MarketplaceOrderRequest> {
  const payload = await requestProductJson(token, '/api/marketplace/orders', {
    method: 'POST',
    body: JSON.stringify({ productCode, quantityKg }),
  });
  if (!isRecord(payload) || !isRecord(payload.order)) {
    throw new Error('The server returned an invalid Marketplace order response.');
  }
  return parseMarketplaceOrderRequest(payload.order);
}

export async function getMarketplaceFavorites(token: string): Promise<string[]> {
  const payload = await requestProductJson(token, '/api/marketplace/favorites');
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.favorites) ||
    payload.favorites.some((productCode) => typeof productCode !== 'string')
  ) {
    throw new Error('The server returned an invalid Marketplace favorites response.');
  }
  return payload.favorites;
}

export async function setMarketplaceFavorite(
  token: string,
  productCode: string,
  favorite: boolean,
): Promise<void> {
  await requestProductJson(
    token,
    `/api/marketplace/favorites/${encodeURIComponent(productCode)}`,
    { method: favorite ? 'PUT' : 'DELETE' },
  );
}

export async function getMarketplaceCart(token: string): Promise<MarketplaceCartItem[]> {
  const payload = await requestProductJson(token, '/api/marketplace/cart');
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    throw new Error('The server returned an invalid Marketplace cart response.');
  }
  return payload.items.map((item): MarketplaceCartItem => {
    if (
      !isRecord(item) ||
      typeof item.quantityKg !== 'number' ||
      !Number.isFinite(item.quantityKg)
    ) {
      throw new Error('The server returned an invalid Marketplace cart item.');
    }
    return { product: parseMarketplaceProduct(item.product), quantityKg: item.quantityKg };
  });
}

export async function updateMarketplaceCartItem(
  token: string,
  productCode: string,
  quantityKg: number,
): Promise<MarketplaceCartItem[]> {
  await requestProductJson(
    token,
    `/api/marketplace/cart/${encodeURIComponent(productCode)}`,
    { method: 'PUT', body: JSON.stringify({ quantityKg }) },
  );
  return getMarketplaceCart(token);
}

export async function removeMarketplaceCartItem(token: string, productCode: string) {
  await requestProductJson(
    token,
    `/api/marketplace/cart/${encodeURIComponent(productCode)}`,
    { method: 'DELETE' },
  );
}

export async function checkoutMarketplaceCart(
  token: string,
): Promise<MarketplaceOrderRequest[]> {
  const payload = await requestProductJson(token, '/api/marketplace/cart/checkout', {
    method: 'POST',
  });
  if (!isRecord(payload) || !Array.isArray(payload.orders)) {
    throw new Error('The server returned an invalid Marketplace checkout response.');
  }
  return payload.orders.map(parseMarketplaceOrderRequest);
}

export async function getMarketplaceTheme(token: string): Promise<MarketplaceTheme> {
  const payload = await requestProductJson(token, '/api/marketplace/preferences');
  if (!isRecord(payload) || (payload.theme !== 'dark' && payload.theme !== 'light')) {
    throw new Error('The server returned an invalid Marketplace preferences response.');
  }
  return payload.theme;
}

export async function setMarketplaceTheme(
  token: string,
  theme: MarketplaceTheme,
): Promise<MarketplaceTheme> {
  const payload = await requestProductJson(token, '/api/marketplace/preferences', {
    method: 'PUT',
    body: JSON.stringify({ theme }),
  });
  if (!isRecord(payload) || (payload.theme !== 'dark' && payload.theme !== 'light')) {
    throw new Error('The server returned an invalid Marketplace preferences response.');
  }
  return payload.theme;
}

export async function getMarketplaceOrderHistory(
  token: string,
): Promise<MarketplaceOrderHistory> {
  const payload = await requestProductJson(token, '/api/marketplace/orders/history');
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.orders) ||
    typeof payload.unreadCount !== 'number' ||
    !Number.isInteger(payload.unreadCount) ||
    payload.unreadCount < 0
  ) {
    throw new Error('The server returned an invalid Marketplace order history response.');
  }
  return {
    orders: payload.orders.map(parseMarketplaceOrderHistoryItem),
    unreadCount: payload.unreadCount,
  };
}

export async function markMarketplaceOrderHistoryRead(token: string): Promise<void> {
  const payload = await requestProductJson(token, '/api/marketplace/orders/history/read', {
    method: 'PUT',
  });
  if (!isRecord(payload) || payload.unreadCount !== 0) {
    throw new Error('The server could not mark Marketplace order updates as read.');
  }
}

export async function getMarketplaceOrderRequests(
  token: string,
): Promise<MarketplaceOrderRecord[]> {
  const payload = await requestProductJson(token, '/api/marketplace/orders');
  if (!isRecord(payload) || !Array.isArray(payload.orders)) {
    throw new Error('The server returned an invalid Marketplace orders response.');
  }
  return payload.orders.map(parseMarketplaceOrderRecord);
}

export async function reviewMarketplaceOrder(
  token: string,
  orderNumber: string,
  status: 'confirmed' | 'rejected',
  rejectionReason?: string,
): Promise<MarketplaceOrderRecord> {
  const payload = await requestProductJson(
    token,
    `/api/marketplace/orders/${encodeURIComponent(orderNumber)}/review`,
    {
      method: 'PUT',
      body: JSON.stringify({ status, rejectionReason }),
    },
  );
  if (!isRecord(payload) || !isRecord(payload.order)) {
    throw new Error('The server returned an invalid Marketplace order review response.');
  }
  return parseMarketplaceOrderRecord(payload.order);
}
