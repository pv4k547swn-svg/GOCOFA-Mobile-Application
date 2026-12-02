import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { useNetworkState } from 'expo-network';

import { getAuthSession, subscribeAuthSession } from '@/lib/auth-session';
import {
  getOfflineMutations,
  subscribeOfflineState,
} from '@/lib/offline-store';
import type { OfflineMutation } from '@/lib/offline-store';
import {
  discardOfflineMutation,
  retryOfflineMutation,
  syncOfflineMutations,
} from '@/lib/offline-client';

export function OfflineStatus() {
  const network = useNetworkState();
  const networkKnown =
    typeof network.isConnected === 'boolean' ||
    typeof network.isInternetReachable === 'boolean';
  const isOnline = network.isConnected ?? network.isInternetReachable ?? false;
  const [userId, setUserId] = useState<string | null>(null);
  const [mutations, setMutations] = useState<OfflineMutation[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [confirmedDiscardId, setConfirmedDiscardId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyMutationId, setBusyMutationId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const session = await getAuthSession();
      const currentUserId = session?.user.id ?? null;
      setUserId(currentUserId);
      setMutations(currentUserId ? await getOfflineMutations(currentUserId) : []);
    } catch (error) {
      setUserId(null);
      setMutations([]);
      setMessage(error instanceof Error ? error.message : 'Unable to read saved offline records.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const unsubscribeOffline = subscribeOfflineState(() => {
      void refresh();
    });
    const unsubscribeAuth = subscribeAuthSession(() => {
      void refresh();
    });
    return () => {
      unsubscribeOffline();
      unsubscribeAuth();
    };
  }, [refresh]);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    void (async () => {
      try {
        const session = await getAuthSession();
        if (!session) return;
        await syncOfflineMutations(session.token, session.user.id);
        if (active) await refresh();
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'Unable to sync saved records.');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isOnline, refresh, userId]);

  const runRetry = async (mutation: OfflineMutation) => {
    if (!userId || !isOnline || busyMutationId) return;
    setBusyMutationId(mutation.id);
    setMessage(null);
    try {
      const session = await getAuthSession();
      if (!session || session.user.id !== userId) {
        throw new Error('Sign in again to sync this saved record.');
      }
      const synced = await retryOfflineMutation(session.token, userId, mutation.id);
      setMessage(synced ? 'Saved record synced.' : 'The server needs this record reviewed.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to sync this saved record.');
    } finally {
      setBusyMutationId(null);
    }
  };

  const discardMutation = async (mutation: OfflineMutation) => {
    if (!userId) return;
    if (confirmedDiscardId !== mutation.id) {
      setConfirmedDiscardId(mutation.id);
      return;
    }
    try {
      await discardOfflineMutation(userId, mutation.id);
      setConfirmedDiscardId(null);
      setMessage('Saved record discarded.');
      if (isOnline) {
        const session = await getAuthSession();
        if (session?.user.id === userId) {
          await syncOfflineMutations(session.token, userId);
        }
      }
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to discard this saved record.');
    }
  };

  const needsReview = mutations.filter((mutation) => mutation.status === 'needs_review').length;
  if (!userId || !networkKnown) return null;
  if (isOnline && mutations.length === 0) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setIsOpen(true)}
        style={[styles.banner, isOnline ? styles.onlineBanner : styles.offlineBanner]}>
        <Text style={styles.bannerText}>
          {isOnline
            ? `${mutations.length} saved record${mutations.length === 1 ? '' : 's'} to sync`
            : 'Offline mode — saved data is available'}
        </Text>
        {needsReview > 0 && (
          <Text style={styles.reviewCount}>
            {needsReview} need{needsReview === 1 ? 's' : ''} review
          </Text>
        )}
      </Pressable>

      <Modal
        animationType="slide"
        onRequestClose={() => setIsOpen(false)}
        transparent
        visible={isOpen}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modal}>
            <View style={styles.heading}>
              <View style={styles.headingText}>
                <Text style={styles.title}>Offline sync</Text>
                <Text style={styles.subtitle}>
                  {isOnline ? 'Connection available' : 'Waiting for an internet connection'}
                </Text>
              </View>
              <Pressable accessibilityRole="button" onPress={() => setIsOpen(false)}>
                <Text style={styles.close}>Close</Text>
              </Pressable>
            </View>

            {message && <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>}
            <ScrollView contentContainerStyle={styles.list}>
              {mutations.length === 0 ? (
                <Text style={styles.empty}>No saved records waiting to sync.</Text>
              ) : mutations.map((mutation) => (
                <View key={mutation.id} style={styles.card}>
                  <Text style={styles.recordTitle}>{recordType(mutation.path)}</Text>
                  <Text style={styles.status}>
                    {mutation.status === 'needs_review' ? 'Needs review' : 'Waiting to sync'}
                  </Text>
                  <Text style={styles.summary}>{recordSummary(mutation)}</Text>
                  {mutation.lastError && (
                    <Text style={styles.error}>{mutation.lastError}</Text>
                  )}
                  {mutation.status === 'needs_review' && (
                    <Text style={styles.warning}>
                      Check the server first. Retrying may create a duplicate if the server saved it.
                    </Text>
                  )}
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={
                        !isOnline ||
                        busyMutationId !== null ||
                        mutation.id !== mutations[0]?.id
                      }
                      onPress={() => void runRetry(mutation)}
                      style={[
                        styles.action,
                        styles.retry,
                        (
                          !isOnline ||
                          busyMutationId !== null ||
                          mutation.id !== mutations[0]?.id
                        ) && styles.disabled,
                      ]}>
                      <Text style={styles.retryText}>
                        {busyMutationId === mutation.id ? 'Syncing…' : 'Retry sync'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void discardMutation(mutation)}
                      style={[styles.action, styles.discard]}>
                      <Text style={styles.discardText}>
                        {confirmedDiscardId === mutation.id ? 'Confirm discard' : 'Discard'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

function recordType(path: string) {
  if (path === '/api/farmers') return 'Farmer';
  if (path === '/api/farms') return 'Farm';
  if (path === '/api/cocoa-purchases') return 'Cocoa purchase';
  if (path === '/api/products') return 'Product';
  return 'Marketplace order';
}

function recordSummary(mutation: OfflineMutation) {
  let payload: unknown;
  try {
    payload = JSON.parse(mutation.body);
  } catch {
    return 'Saved record details are unavailable.';
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return 'Saved record details are unavailable.';
  }
  const record = payload as Record<string, unknown>;
  const farmer = typeof record.fullName === 'string' ? record.fullName : null;
  if (farmer) return farmer;
  const name = typeof record.name === 'string' ? record.name : null;
  const productCode = typeof record.productCode === 'string' ? record.productCode : null;
  const quantity = typeof record.quantityKg === 'string' || typeof record.quantityKg === 'number'
    ? `${record.quantityKg} kg`
    : null;
  const coordinates = typeof record.latitude === 'number' && typeof record.longitude === 'number'
    ? `${record.latitude.toFixed(5)}, ${record.longitude.toFixed(5)}`
    : null;
  return [name ?? productCode, quantity, coordinates].filter(Boolean).join(' · ') ||
    'Saved record details are available for review.';
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 40,
    paddingHorizontal: 16,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offlineBanner: { backgroundColor: '#8B3E08' },
  onlineBanner: { backgroundColor: '#123C91' },
  bannerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  reviewCount: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(12, 24, 42, 0.48)',
  },
  modal: {
    maxHeight: '85%',
    minHeight: '40%',
    padding: 20,
    paddingBottom: 28,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headingText: { gap: 4 },
  title: { color: '#17243A', fontSize: 20, fontWeight: '800' },
  subtitle: { color: '#68758A', fontSize: 13 },
  close: { color: '#123C91', fontSize: 14, fontWeight: '700' },
  message: { marginTop: 12, color: '#123C91', fontSize: 13 },
  list: { gap: 12, paddingVertical: 16 },
  empty: { paddingVertical: 20, color: '#68758A', textAlign: 'center' },
  card: {
    padding: 14,
    borderWidth: 1,
    borderColor: '#D9E1ED',
    borderRadius: 14,
    gap: 6,
  },
  recordTitle: { color: '#17243A', fontSize: 15, fontWeight: '700' },
  status: { color: '#68758A', fontSize: 13 },
  summary: { color: '#17243A', fontSize: 13 },
  error: { color: '#B42318', fontSize: 13 },
  warning: { color: '#8B3E08', fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  action: { flex: 1, alignItems: 'center', borderRadius: 9, paddingVertical: 10 },
  retry: { backgroundColor: '#123C91' },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  discard: { backgroundColor: '#FEE4E2' },
  discardText: { color: '#B42318', fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
