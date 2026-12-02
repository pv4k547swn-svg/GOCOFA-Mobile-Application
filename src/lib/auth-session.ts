import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import type { AuthSession } from './auth-api';

const sessionKey = 'gocofa.auth-session';
const rememberedContactKey = 'gocofa.remembered-contact';
let webSession: string | null = null;
let webRememberedContact: string | null = null;
const authSessionListeners = new Set<() => void>();

export function subscribeAuthSession(listener: () => void) {
  authSessionListeners.add(listener);
  return () => {
    authSessionListeners.delete(listener);
  };
}

function notifyAuthSessionChanged() {
  authSessionListeners.forEach((listener) => listener());
}

export type RememberedContact = {
  method: 'email' | 'phone';
  value: string;
};

export function getSignedInHomeRoute(role: string): '/admin' | '/home' | '/marketplace' {
  if (role === 'admin') return '/admin';
  if (role === 'user') return '/marketplace';
  return '/home';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAuthSession(value: unknown): value is AuthSession {
  if (!isRecord(value) || !isRecord(value.user)) {
    return false;
  }
  const user = value.user;
  return (
    typeof value.token === 'string' &&
    typeof user.id === 'string' &&
    typeof user.fullName === 'string' &&
    (typeof user.email === 'string' || user.email === null) &&
    (typeof user.phone === 'string' || user.phone === null) &&
    typeof user.role === 'string' &&
    (user.profilePhoto === undefined ||
      user.profilePhoto === null ||
      (isRecord(user.profilePhoto) &&
        typeof user.profilePhoto.secureUrl === 'string' &&
        typeof user.profilePhoto.publicId === 'string'))
  );
}

async function readSessionValue() {
  return Platform.OS === 'web'
    ? webSession
    : SecureStore.getItemAsync(sessionKey);
}

async function writeSessionValue(value: string) {
  if (Platform.OS === 'web') {
    webSession = value;
    return;
  }
  await SecureStore.setItemAsync(sessionKey, value);
}

export async function saveAuthSession(session: AuthSession) {
  await writeSessionValue(JSON.stringify(session));
  notifyAuthSessionChanged();
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const value = await readSessionValue();
  if (value === null) {
    return null;
  }

  let session: unknown;
  try {
    session = JSON.parse(value);
  } catch {
    throw new Error('Saved sign-in data is corrupted. Please log in again.');
  }
  if (!isAuthSession(session)) {
    throw new Error('Saved sign-in data is invalid. Please log in again.');
  }
  return session;
}

export async function clearAuthSession() {
  if (Platform.OS === 'web') {
    webSession = null;
    notifyAuthSessionChanged();
    return;
  }
  await SecureStore.deleteItemAsync(sessionKey);
  notifyAuthSessionChanged();
}

function isRememberedContact(value: unknown): value is RememberedContact {
  return (
    isRecord(value) &&
    (value.method === 'email' || value.method === 'phone') &&
    typeof value.value === 'string' &&
    value.value.length > 0
  );
}

async function readRememberedContactValue() {
  return Platform.OS === 'web'
    ? webRememberedContact
    : SecureStore.getItemAsync(rememberedContactKey);
}

async function writeRememberedContactValue(value: string | null) {
  if (Platform.OS === 'web') {
    webRememberedContact = value;
    return;
  }
  if (value === null) {
    await SecureStore.deleteItemAsync(rememberedContactKey);
    return;
  }
  await SecureStore.setItemAsync(rememberedContactKey, value);
}

export async function saveRememberedContact(contact: RememberedContact) {
  await writeRememberedContactValue(JSON.stringify(contact));
}

export async function clearRememberedContact() {
  await writeRememberedContactValue(null);
}

export async function getRememberedContact(): Promise<RememberedContact | null> {
  const value = await readRememberedContactValue();
  if (value === null) {
    return null;
  }

  let contact: unknown;
  try {
    contact = JSON.parse(value);
  } catch {
    await clearRememberedContact();
    return null;
  }
  if (!isRememberedContact(contact)) {
    await clearRememberedContact();
    return null;
  }
  return contact;
}
