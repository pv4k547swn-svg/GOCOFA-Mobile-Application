import { AuthApiError } from './auth-api';
import { getApiBaseUrl } from './api-url';
import { fetchWithOfflineSupport } from './offline-client';

export type AdminDirectoryRole = 'user' | 'agent' | 'field_officer';

export type AdminDirectoryUser = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: AdminDirectoryRole;
  createdAt: string;
  updatedAt: string;
};

export type AdminCustomer = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  rejectedOrders: number;
  cancelledOrders: number;
  lastOrderAt: string | null;
};

export type AdminCustomerOrder = {
  orderNumber: string;
  productCode: string;
  productName: string;
  quantityKg: number;
  pricePerKg: number;
  totalCost: number;
  status: 'pending' | 'confirmed' | 'rejected' | 'cancelled';
  createdAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
};

export type AdminAnalytics = {
  roleCounts: Record<AdminDirectoryRole, number>;
  monthlyRegistrations: { month: string; count: number }[];
};

export type AdminPermissionAction = 'create' | 'read' | 'update' | 'delete';

export type AdminPermission = {
  id: string;
  resource: string;
  action: AdminPermissionAction;
  key: string;
};

export type AdminRole = {
  id: string;
  name: string;
  description: string;
  permissions: string[];
};

const adminDirectoryRoles: AdminDirectoryRole[] = ['user', 'agent', 'field_officer'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAdminDirectoryRole(value: unknown): value is AdminDirectoryRole {
  return value === 'user' || value === 'agent' || value === 'field_officer';
}

function isAdminCustomerOrderStatus(
  value: unknown,
): value is AdminCustomerOrder['status'] {
  return (
    value === 'pending' ||
    value === 'confirmed' ||
    value === 'rejected' ||
    value === 'cancelled'
  );
}

function isAdminPermissionAction(value: unknown): value is AdminPermissionAction {
  return value === 'create' || value === 'read' || value === 'update' || value === 'delete';
}

function parseAdminDirectoryUser(value: unknown): AdminDirectoryUser {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.fullName !== 'string' ||
    !(typeof value.email === 'string' || value.email === null) ||
    !(typeof value.phone === 'string' || value.phone === null) ||
    !isAdminDirectoryRole(value.role) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid directory entry.');
  }

  return {
    id: value.id,
    fullName: value.fullName,
    email: value.email,
    phone: value.phone,
    role: value.role,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseAdminCustomer(value: unknown): AdminCustomer {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.fullName !== 'string' ||
    !(typeof value.email === 'string' || value.email === null) ||
    !(typeof value.phone === 'string' || value.phone === null) ||
    typeof value.createdAt !== 'string' ||
    typeof value.totalOrders !== 'number' ||
    !Number.isInteger(value.totalOrders) ||
    typeof value.pendingOrders !== 'number' ||
    !Number.isInteger(value.pendingOrders) ||
    typeof value.confirmedOrders !== 'number' ||
    !Number.isInteger(value.confirmedOrders) ||
    typeof value.rejectedOrders !== 'number' ||
    !Number.isInteger(value.rejectedOrders) ||
    typeof value.cancelledOrders !== 'number' ||
    !Number.isInteger(value.cancelledOrders) ||
    !(typeof value.lastOrderAt === 'string' || value.lastOrderAt === null)
  ) {
    throw new Error('The server returned an invalid customer record.');
  }
  return {
    id: value.id,
    fullName: value.fullName,
    email: value.email,
    phone: value.phone,
    createdAt: value.createdAt,
    totalOrders: value.totalOrders,
    pendingOrders: value.pendingOrders,
    confirmedOrders: value.confirmedOrders,
    rejectedOrders: value.rejectedOrders,
    cancelledOrders: value.cancelledOrders,
    lastOrderAt: value.lastOrderAt,
  };
}

function parseAdminCustomerOrder(value: unknown): AdminCustomerOrder {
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
    !isAdminCustomerOrderStatus(value.status) ||
    typeof value.createdAt !== 'string' ||
    !(typeof value.reviewedAt === 'string' || value.reviewedAt === null) ||
    !(typeof value.rejectionReason === 'string' || value.rejectionReason === null)
  ) {
    throw new Error('The server returned an invalid customer order.');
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
  };
}

async function requestAdminJson(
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
      : 'The admin request could not be completed.';
    throw new AuthApiError(message, response.status);
  }
  return payload;
}

export async function getAdminDirectory(
  token: string,
  role: AdminDirectoryRole,
): Promise<AdminDirectoryUser[]> {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}/api/admin/users?role=${role}`, {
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
      : 'The directory could not be loaded.';
    throw new AuthApiError(message, response.status);
  }
  if (!isRecord(payload) || !Array.isArray(payload.users)) {
    throw new Error('The server returned an invalid directory response.');
  }

  return payload.users.map((user): AdminDirectoryUser => {
    const parsedUser = parseAdminDirectoryUser(user);
    if (parsedUser.role !== role) {
      throw new Error('The server returned an invalid directory entry.');
    }
    return parsedUser;
  });
}

export async function getAdminUsers(token: string): Promise<AdminDirectoryUser[]> {
  const payload = await requestAdminJson(token, '/api/admin/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isRecord(payload) || !Array.isArray(payload.users)) {
    throw new Error('The server returned an invalid directory response.');
  }

  return payload.users.map(parseAdminDirectoryUser);
}

export async function getAdminCustomers(token: string): Promise<AdminCustomer[]> {
  const payload = await requestAdminJson(token, '/api/admin/customers', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isRecord(payload) || !Array.isArray(payload.customers)) {
    throw new Error('The server returned an invalid customer directory response.');
  }
  return payload.customers.map(parseAdminCustomer);
}

export async function getAdminCustomerOrders(
  token: string,
  customerId: string,
): Promise<AdminCustomerOrder[]> {
  const payload = await requestAdminJson(
    token,
    `/api/admin/customers/${encodeURIComponent(customerId)}/orders`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!isRecord(payload) || !Array.isArray(payload.orders)) {
    throw new Error('The server returned an invalid customer order history response.');
  }
  return payload.orders.map(parseAdminCustomerOrder);
}

export async function createAdminUser(
  token: string,
  input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: AdminDirectoryRole;
  },
): Promise<AdminDirectoryUser> {
  const payload = await requestAdminJson(token, '/api/admin/users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
  if (!isRecord(payload) || !isRecord(payload.user)) {
    throw new Error('The server returned an invalid user creation response.');
  }
  return parseAdminDirectoryUser(payload.user);
}

export async function updateAdminUserRole(
  token: string,
  userId: string,
  role: AdminDirectoryRole,
): Promise<AdminDirectoryUser> {
  const payload = await requestAdminJson(
    token,
    `/api/admin/users/${encodeURIComponent(userId)}/role`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role }),
    },
  );
  if (!isRecord(payload) || !isRecord(payload.user)) {
    throw new Error('The server returned an invalid user role update response.');
  }

  const updatedUser = parseAdminDirectoryUser(payload.user);
  if (updatedUser.id !== userId || updatedUser.role !== role) {
    throw new Error('The server returned an inconsistent user role update response.');
  }
  return updatedUser;
}

export async function getAdminAnalytics(token: string): Promise<AdminAnalytics> {
  const apiUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetchWithOfflineSupport(`${apiUrl}/api/admin/analytics`, {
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
      : 'Analytics could not be loaded.';
    throw new AuthApiError(message, response.status);
  }
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.roleCounts) ||
    !Array.isArray(payload.monthlyRegistrations)
  ) {
    throw new Error('The server returned an invalid analytics response.');
  }

  const roleCounts: AdminAnalytics['roleCounts'] = {
    user: 0,
    agent: 0,
    field_officer: 0,
  };
  const seenRoles = new Set<AdminDirectoryRole>();
  for (const item of payload.roleCounts) {
    if (
      !isRecord(item) ||
      !isAdminDirectoryRole(item.role) ||
      typeof item.count !== 'number' ||
      !Number.isSafeInteger(item.count) ||
      item.count < 0 ||
      seenRoles.has(item.role)
    ) {
      throw new Error('The server returned invalid role analytics.');
    }

    const role = item.role;
    seenRoles.add(role);
    roleCounts[role] = item.count;
  }
  if (seenRoles.size !== adminDirectoryRoles.length) {
    throw new Error('The server returned incomplete role analytics.');
  }

  const seenMonths = new Set<string>();
  const monthlyRegistrations = payload.monthlyRegistrations.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.month !== 'string' ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month) ||
      typeof item.count !== 'number' ||
      !Number.isSafeInteger(item.count) ||
      item.count < 0 ||
      seenMonths.has(item.month)
    ) {
      throw new Error('The server returned invalid monthly registration analytics.');
    }

    seenMonths.add(item.month);
    return { month: item.month, count: item.count };
  });
  if (monthlyRegistrations.length !== 6) {
    throw new Error('The server returned incomplete monthly registration analytics.');
  }

  return { roleCounts, monthlyRegistrations };
}

export async function getAdminRoles(token: string): Promise<AdminRole[]> {
  const payload = await requestAdminJson(token, '/api/admin/roles', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isRecord(payload) || !Array.isArray(payload.roles)) {
    throw new Error('The server returned an invalid roles response.');
  }

  const seenRoleNames = new Set<string>();
  return payload.roles.map((value): AdminRole => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.name !== 'string' ||
      typeof value.description !== 'string' ||
      !Array.isArray(value.permissions) ||
      value.permissions.some((permission) => typeof permission !== 'string') ||
      seenRoleNames.has(value.name)
    ) {
      throw new Error('The server returned an invalid role.');
    }

    seenRoleNames.add(value.name);
    return {
      id: value.id,
      name: value.name,
      description: value.description,
      permissions: value.permissions,
    };
  });
}

export async function getAdminPermissions(token: string): Promise<AdminPermission[]> {
  const payload = await requestAdminJson(token, '/api/admin/permissions', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isRecord(payload) || !Array.isArray(payload.permissions)) {
    throw new Error('The server returned an invalid permissions response.');
  }

  const seenKeys = new Set<string>();
  return payload.permissions.map((value): AdminPermission => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.resource !== 'string' ||
      !/^[a-z][a-z0-9_]*$/.test(value.resource) ||
      !isAdminPermissionAction(value.action) ||
      value.key !== `${value.resource}:${value.action}` ||
      seenKeys.has(value.key)
    ) {
      throw new Error('The server returned an invalid permission.');
    }

    seenKeys.add(value.key);
    return {
      id: value.id,
      resource: value.resource,
      action: value.action,
      key: value.key,
    };
  });
}

export async function updateAdminRolePermissions(
  token: string,
  roleName: string,
  permissions: string[],
): Promise<string[]> {
  const payload = await requestAdminJson(
    token,
    `/api/admin/roles/${encodeURIComponent(roleName)}/permissions`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ permissions }),
    },
  );
  if (
    !isRecord(payload) ||
    payload.role !== roleName ||
    !Array.isArray(payload.permissions) ||
    payload.permissions.some((permission) => typeof permission !== 'string')
  ) {
    throw new Error('The server returned an invalid role update response.');
  }

  return payload.permissions;
}
