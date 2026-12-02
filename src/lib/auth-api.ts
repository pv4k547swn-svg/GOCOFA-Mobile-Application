import { getApiBaseUrl } from './api-url';

export type AuthUser = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  permissions: string[];
  profilePhoto?: { secureUrl: string; publicId: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthSession = {
  token: string;
  user: AuthUser;
};

type Credentials = {
  email: string;
  method: 'email' | 'phone';
  password: string;
  phone: string;
};

type SignupCredentials = Credentials & {
  fullName: string;
};

export class AuthApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseUser(value: unknown): AuthUser {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.fullName !== 'string' ||
    !(typeof value.email === 'string' || value.email === null) ||
    !(typeof value.phone === 'string' || value.phone === null) ||
    typeof value.role !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string' ||
    (value.profilePhoto !== undefined &&
      value.profilePhoto !== null &&
      (!isRecord(value.profilePhoto) ||
        typeof value.profilePhoto.secureUrl !== 'string' ||
        typeof value.profilePhoto.publicId !== 'string')) ||
    (value.permissions !== undefined &&
      (!Array.isArray(value.permissions) ||
        value.permissions.some((permission) => typeof permission !== 'string')))
  ) {
    throw new Error('The server returned an invalid user profile.');
  }

  return {
    id: value.id,
    fullName: value.fullName,
    email: value.email,
    phone: value.phone,
    role: value.role,
    permissions: Array.isArray(value.permissions) ? value.permissions : [],
    profilePhoto:
      isRecord(value.profilePhoto) &&
      typeof value.profilePhoto.secureUrl === 'string' &&
      typeof value.profilePhoto.publicId === 'string'
        ? {
            secureUrl: value.profilePhoto.secureUrl,
            publicId: value.profilePhoto.publicId,
          }
        : null,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

async function request(path: string, options: RequestInit = {}): Promise<unknown> {
  const apiUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
  } catch {
    throw new Error(`Cannot reach the Gocofa API at ${apiUrl}. Check that the server is running.`);
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The request could not be completed.';
    throw new AuthApiError(message, response.status);
  }

  return payload;
}

export function formatSierraLeonePhone(value: string) {
  const digits = value.replace(/\D/g, '');
  const nationalNumber =
    digits.length === 11 && digits.startsWith('232') ? digits.slice(3) : digits;
  if (nationalNumber.length !== 8) {
    throw new Error('Enter an 8-digit phone number after the +232 prefix.');
  }
  return `+232${nationalNumber}`;
}

function contactPayload(credentials: Credentials) {
  if (credentials.method === 'email') {
    return { email: credentials.email.trim().toLowerCase() };
  }
  return { phone: formatSierraLeonePhone(credentials.phone) };
}

function parseAuthSession(value: unknown): AuthSession {
  if (!isRecord(value) || typeof value.token !== 'string') {
    throw new Error('The server returned an invalid authentication response.');
  }
  return { token: value.token, user: parseUser(value.user) };
}

export async function signUp(credentials: SignupCredentials): Promise<AuthSession> {
  const payload = await request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      fullName: credentials.fullName.trim(),
      ...contactPayload(credentials),
      password: credentials.password,
    }),
  });
  return parseAuthSession(payload);
}

export async function signIn(credentials: Credentials): Promise<AuthSession> {
  const payload = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      ...contactPayload(credentials),
      password: credentials.password,
    }),
  });
  return parseAuthSession(payload);
}

export async function requestPasswordReset(email: string): Promise<string> {
  const payload = await request('/api/auth/password/forgot', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  if (!isRecord(payload) || typeof payload.message !== 'string') {
    throw new Error('The server returned an invalid password reset response.');
  }
  return payload.message;
}

export async function resetPassword(token: string, newPassword: string): Promise<string> {
  const payload = await request('/api/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
  if (!isRecord(payload) || typeof payload.message !== 'string') {
    throw new Error('The server returned an invalid password reset response.');
  }
  return payload.message;
}

export async function getCurrentUser(token: string): Promise<AuthUser> {
  const payload = await request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isRecord(payload)) {
    throw new Error('The server returned an invalid user profile.');
  }
  return parseUser(payload.user);
}

export async function updateUserProfile(  token: string,
  input: {
    fullName: string;
    contact?: { method: 'email' | 'phone'; value: string; currentPassword: string };
  },
): Promise<AuthUser> {
  const contact = input.contact
    ? input.contact.method === 'email'
      ? { email: input.contact.value.trim().toLowerCase(), currentPassword: input.contact.currentPassword }
      : { phone: formatSierraLeonePhone(input.contact.value), currentPassword: input.contact.currentPassword }
    : {};
  const payload = await request('/api/auth/profile', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fullName: input.fullName.trim(), ...contact }),
  });
  if (!isRecord(payload) || !isRecord(payload.user)) {
    throw new Error('The server returned an invalid profile update response.');
  }
  return parseUser(payload.user);
}

export async function updateProfilePhoto(
  token: string,
  photo: { secureUrl: string; publicId: string },
): Promise<AuthUser> {
  const payload = await request('/api/auth/profile/photo', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ photo }),
  });
  if (!isRecord(payload) || !isRecord(payload.user)) {
    throw new Error('The server returned an invalid profile photo response.');
  }
  return parseUser(payload.user);
}

export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await request('/api/auth/password', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
