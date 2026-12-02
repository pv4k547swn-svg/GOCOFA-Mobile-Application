import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import {
  getAdminAuditLogs,
  getAdminNotifications,
  getNotificationRecipients,
  getUserNotifications,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  sendAdminNotification,
} from '@/lib/notification-api';
import type {
  AdminNotification,
  AuditLogEntry,
  NotificationAudience,
  NotificationPage,
  NotificationRecipient,
  UserNotification,
} from '@/lib/notification-api';

type AdminTab = 'inbox' | 'compose' | 'sent' | 'audit';

const pageSize = 25;
const recipientPreviewLimit = 50;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function roleLabel(role: string) {
  return role === 'field_officer'
    ? 'Field officer'
    : role === 'agent'
      ? 'Buying agent'
      : role === 'admin'
        ? 'Administrator'
        : 'Customer';
}

function loadErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function NotificationAuditScreen({
  token,
  isAdmin,
}: {
  token: string;
  isAdmin: boolean;
}) {
  const [activeTab, setActiveTab] = useState<AdminTab>('inbox');
  const [inbox, setInbox] = useState<UserNotification[]>([]);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [inboxHasMore, setInboxHasMore] = useState(false);
  const [isLoadingInbox, setIsLoadingInbox] = useState(false);
  const [sentNotifications, setSentNotifications] = useState<AdminNotification[]>([]);
  const [sentHasMore, setSentHasMore] = useState(false);
  const [isLoadingSent, setIsLoadingSent] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [recipients, setRecipients] = useState<NotificationRecipient[]>([]);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [audience, setAudience] = useState<NotificationAudience>('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoadingRecipients, setIsLoadingRecipients] = useState(false);
  const [hasMoreRecipients, setHasMoreRecipients] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [busyNotificationId, setBusyNotificationId] = useState<string | null>(null);
  const recipientRequestId = useRef(0);
  const inboxOffset = useRef(0);
  const sentOffset = useRef(0);
  const auditOffset = useRef(0);

  const loadInbox = useCallback(async (reset = true) => {
    const offset = reset ? 0 : inboxOffset.current;
    setIsLoadingInbox(true);
    setError(null);
    try {
      const page: NotificationPage = await getUserNotifications(token, offset, pageSize);
      setInbox((current) => reset ? page.notifications : [...current, ...page.notifications]);
      setInboxUnreadCount(page.unreadCount);
      inboxOffset.current = page.nextOffset;
      setInboxHasMore(page.hasMore);
    } catch (loadError) {
      setError(loadErrorMessage(loadError, 'Unable to load your notifications.'));
    } finally {
      setIsLoadingInbox(false);
    }
  }, [token]);

  const loadSent = useCallback(async (reset = true) => {
    const offset = reset ? 0 : sentOffset.current;
    setIsLoadingSent(true);
    setError(null);
    try {
      const page = await getAdminNotifications(token, offset, pageSize);
      setSentNotifications((current) => reset ? page.items : [...current, ...page.items]);
      sentOffset.current = page.nextOffset;
      setSentHasMore(page.hasMore);
    } catch (loadError) {
      setError(loadErrorMessage(loadError, 'Unable to load sent notifications.'));
    } finally {
      setIsLoadingSent(false);
    }
  }, [token]);

  const loadAudit = useCallback(async (reset = true) => {
    const offset = reset ? 0 : auditOffset.current;
    setIsLoadingAudit(true);
    setError(null);
    try {
      const page = await getAdminAuditLogs(token, offset, pageSize, auditSearch.trim());
      setAuditLogs((current) => reset ? page.items : [...current, ...page.items]);
      auditOffset.current = page.nextOffset;
      setAuditHasMore(page.hasMore);
    } catch (loadError) {
      setError(loadErrorMessage(loadError, 'Unable to load audit activity.'));
    } finally {
      setIsLoadingAudit(false);
    }
  }, [auditSearch, token]);

  useEffect(() => {
    void loadInbox(true);
  }, [loadInbox]);

  useEffect(() => {
    if (!isAdmin || activeTab !== 'sent') return;
    void loadSent(true);
  }, [activeTab, isAdmin, loadSent]);

  useEffect(() => {
    if (!isAdmin || activeTab !== 'audit') return;
    const timer = setTimeout(() => void loadAudit(true), 250);
    return () => clearTimeout(timer);
  }, [activeTab, auditSearch, isAdmin, loadAudit]);

  useEffect(() => {
    if (!isAdmin || activeTab !== 'compose' || audience !== 'selected') return;
    const requestId = ++recipientRequestId.current;
    const timer = setTimeout(async () => {
      setIsLoadingRecipients(true);
      setError(null);
      try {
        const result = await getNotificationRecipients(token, recipientSearch.trim());
        if (recipientRequestId.current !== requestId) return;
        setRecipients(result.recipients);
        setHasMoreRecipients(result.hasMore);
      } catch (loadError) {
        if (recipientRequestId.current === requestId) {
          setError(loadErrorMessage(loadError, 'Unable to load notification recipients.'));
        }
      } finally {
        if (recipientRequestId.current === requestId) setIsLoadingRecipients(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [activeTab, audience, isAdmin, recipientSearch, token]);

  const handleMarkRead = async (notification: UserNotification) => {
    if (notification.readAt) return;
    setBusyNotificationId(notification.id);
    setError(null);
    try {
      const readAt = await markUserNotificationRead(token, notification.id);
      setInbox((current) => current.map((item) =>
        item.id === notification.id ? { ...item, readAt } : item,
      ));
      setInboxUnreadCount((current) => Math.max(0, current - 1));
    } catch (readError) {
      setError(loadErrorMessage(readError, 'Unable to mark this notification as read.'));
    } finally {
      setBusyNotificationId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyNotificationId('all');
    setError(null);
    try {
      await markAllUserNotificationsRead(token);
      await loadInbox(true);
    } catch (readError) {
      setError(loadErrorMessage(readError, 'Unable to mark notifications as read.'));
    } finally {
      setBusyNotificationId(null);
    }
  };

  const toggleRecipient = (recipientId: string) => {
    setNotice(null);
    if (!selectedIds.has(recipientId) && selectedIds.size >= 500) {
      setError('You can select up to 500 recipients for one alert.');
      return;
    }
    setSelectedIds((current) => {
      const updated = new Set(current);
      if (updated.has(recipientId)) {
        updated.delete(recipientId);
      } else {
        updated.add(recipientId);
      }
      return updated;
    });
  };

  const handleSend = async () => {
    setIsSending(true);
    setError(null);
    setNotice(null);
    try {
      const notification = await sendAdminNotification(token, {
        title,
        message,
        audience,
        ...(audience === 'selected' ? { userIds: [...selectedIds] } : {}),
      });
      setTitle('');
      setMessage('');
      setSelectedIds(new Set());
      setRecipientSearch('');
      setNotice(`Alert sent to ${notification.recipientCount} account${notification.recipientCount === 1 ? '' : 's'}.`);
      setActiveTab('sent');
    } catch (sendError) {
      setError(loadErrorMessage(sendError, 'Unable to send this alert.'));
    } finally {
      setIsSending(false);
    }
  };

  const tabs: { id: AdminTab; label: string }[] = isAdmin
    ? [
        { id: 'inbox', label: 'Inbox' },
        { id: 'compose', label: 'Compose' },
        { id: 'sent', label: 'Sent' },
        { id: 'audit', label: 'Audit log' },
      ]
    : [{ id: 'inbox', label: 'Inbox' }];

  return (
    <View style={styles.container}>
      {isAdmin && (
        <View style={styles.tabs}>
          {tabs.map((tab) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: activeTab === tab.id }}
              key={tab.id}
              onPress={() => {
                setActiveTab(tab.id);
                setError(null);
                setNotice(null);
              }}
              style={[styles.tab, activeTab === tab.id && styles.tabSelected]}>
              <Text style={[styles.tabText, activeTab === tab.id && styles.tabTextSelected]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {notice && (
        <View accessibilityLiveRegion="polite" style={styles.notice}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}
      {error && (
        <View accessibilityLiveRegion="polite" style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {activeTab === 'inbox' ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.headerCopy}>
              <Text style={styles.sectionTitle}>Notifications</Text>
              <Text style={styles.mutedText}>
                {inboxUnreadCount > 0
                  ? `${inboxUnreadCount} unread alert${inboxUnreadCount === 1 ? '' : 's'}`
                  : 'Your alerts and updates'}
              </Text>
            </View>
            {inboxUnreadCount > 0 && (
              <Pressable
                accessibilityRole="button"
                disabled={busyNotificationId === 'all'}
                onPress={() => void handleMarkAllRead()}
                style={styles.smallButton}>
                <Text style={styles.smallButtonText}>Mark all read</Text>
              </Pressable>
            )}
          </View>
          {isLoadingInbox && inbox.length === 0 ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.mutedText}>Loading notifications…</Text>
            </View>
          ) : inbox.length === 0 ? (
            <View style={styles.empty}>
              <MaterialDesignIcons color={colors.muted} name="bell-outline" size={30} />
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.mutedText}>Alerts sent to your account will appear here.</Text>
            </View>
          ) : (
            <View style={styles.cardList}>
              {inbox.map((notification) => (
                <View
                  key={notification.id}
                  style={[styles.card, !notification.readAt && styles.unreadCard]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{notification.title}</Text>
                    {!notification.readAt && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={styles.bodyText}>{notification.message}</Text>
                  <Text style={styles.mutedText}>
                    From {notification.createdByName} · {formatDate(notification.createdAt)}
                  </Text>
                  {!notification.readAt && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busyNotificationId === notification.id}
                      onPress={() => void handleMarkRead(notification)}
                      style={styles.inlineButton}>
                      <Text style={styles.inlineButtonText}>
                        {busyNotificationId === notification.id ? 'Saving…' : 'Mark as read'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
          {inboxHasMore && (
            <Pressable
              accessibilityRole="button"
              disabled={isLoadingInbox}
              onPress={() => void loadInbox(false)}
              style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>
                {isLoadingInbox ? 'Loading…' : 'Load more'}
              </Text>
            </Pressable>
          )}
          {isLoadingInbox && inbox.length > 0 && <ActivityIndicator color={colors.primary} />}
        </View>
      ) : activeTab === 'compose' && isAdmin ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Send an alert</Text>
          <Text style={styles.mutedText}>
            Alerts appear in recipients’ in-app inboxes. They are not sent by SMS or email.
          </Text>
          <Text style={styles.label}>Audience</Text>
          <View style={styles.choiceRow}>
            {([
              ['all', 'All accounts'],
              ['selected', 'Selected accounts'],
            ] as const).map(([value, label]) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: audience === value }}
                key={value}
                onPress={() => {
                  setAudience(value);
                  setError(null);
                }}
                style={[styles.choice, audience === value && styles.choiceSelected]}>
                <Text style={[styles.choiceText, audience === value && styles.choiceTextSelected]}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          {audience === 'selected' && (
            <View style={styles.recipientPanel}>
              <TextInput
                accessibilityLabel="Search recipients"
                autoCapitalize="none"
                onChangeText={setRecipientSearch}
                placeholder="Search name, email, phone, or role"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={recipientSearch}
              />
              <Text style={styles.mutedText}>
                {selectedIds.size} selected · select up to 500 accounts
              </Text>
              {isLoadingRecipients ? (
                <ActivityIndicator color={colors.primary} />
              ) : recipients.length === 0 ? (
                <Text style={styles.mutedText}>No matching accounts.</Text>
              ) : (
                <ScrollView nestedScrollEnabled style={styles.recipientList}>
                  {recipients.slice(0, recipientPreviewLimit).map((recipient) => {
                    const selected = selectedIds.has(recipient.id);
                    return (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        key={recipient.id}
                        onPress={() => toggleRecipient(recipient.id)}
                        style={styles.recipientRow}>
                        <MaterialDesignIcons
                          color={selected ? colors.primary : colors.muted}
                          name={selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
                          size={21}
                        />
                        <View style={styles.recipientCopy}>
                          <Text numberOfLines={1} style={styles.cardTitle}>{recipient.fullName}</Text>
                          <Text numberOfLines={1} style={styles.mutedText}>
                            {roleLabel(recipient.role)} · {recipient.email ?? recipient.phone ?? 'No contact'}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {hasMoreRecipients && (
                <Text style={styles.mutedText}>
                  Showing the first {recipientPreviewLimit} matches. Search to narrow the list.
                </Text>
              )}
            </View>
          )}
          <Text style={styles.label}>Title</Text>
          <TextInput
            maxLength={120}
            onChangeText={setTitle}
            placeholder="Alert title"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={title}
          />
          <Text style={styles.label}>Message</Text>
          <TextInput
            maxLength={2000}
            multiline
            onChangeText={setMessage}
            placeholder="Write the alert message"
            placeholderTextColor={colors.muted}
            style={[styles.input, styles.messageInput]}
            textAlignVertical="top"
            value={message}
          />
          <Pressable
            accessibilityRole="button"
            disabled={
              isSending ||
              !title.trim() ||
              !message.trim() ||
              (audience === 'selected' && selectedIds.size === 0)
            }
            onPress={() => void handleSend()}
            style={[
              styles.primaryButton,
              (isSending ||
                !title.trim() ||
                !message.trim() ||
                (audience === 'selected' && selectedIds.size === 0)) &&
                styles.disabledButton,
            ]}>
            <Text style={styles.primaryButtonText}>{isSending ? 'Sending…' : 'Send alert'}</Text>
          </Pressable>
        </View>
      ) : activeTab === 'sent' && isAdmin ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Sent alerts</Text>
          {isLoadingSent && sentNotifications.length === 0 ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.mutedText}>Loading sent alerts…</Text>
            </View>
          ) : sentNotifications.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No alerts sent yet</Text>
              <Text style={styles.mutedText}>Alerts you send will be listed here.</Text>
            </View>
          ) : (
            <View style={styles.cardList}>
              {sentNotifications.map((notification) => (
                <View key={notification.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{notification.title}</Text>
                  <Text style={styles.bodyText}>{notification.message}</Text>
                  <Text style={styles.mutedText}>
                    {notification.audience === 'all' ? 'All accounts' : 'Selected accounts'} ·{' '}
                    {notification.recipientCount} recipients · {notification.readCount} read
                  </Text>
                  <Text style={styles.mutedText}>
                    Sent by {notification.createdByName} · {formatDate(notification.createdAt)}
                  </Text>
                </View>
              ))}
            </View>
          )}
          {sentHasMore && (
            <Pressable
              accessibilityRole="button"
              disabled={isLoadingSent}
              onPress={() => void loadSent(false)}
              style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>
                {isLoadingSent ? 'Loading…' : 'Load more'}
              </Text>
            </Pressable>
          )}
          {isLoadingSent && sentNotifications.length > 0 && <ActivityIndicator color={colors.primary} />}
        </View>
      ) : activeTab === 'audit' && isAdmin ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Audit log</Text>
          <Text style={styles.mutedText}>
            Successful API changes by account, including the field names changed. Sensitive values are not stored.
          </Text>
          <TextInput
            accessibilityLabel="Search audit log"
            autoCapitalize="none"
            onChangeText={setAuditSearch}
            placeholder="Search actor, role, action, or resource"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={auditSearch}
          />
          {isLoadingAudit && auditLogs.length === 0 ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.mutedText}>Loading audit activity…</Text>
            </View>
          ) : auditLogs.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No matching activity</Text>
              <Text style={styles.mutedText}>Successful changes will be recorded here.</Text>
            </View>
          ) : (
            <View style={styles.cardList}>
              {auditLogs.map((entry) => (
                <View key={entry.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{entry.actorName}</Text>
                    <Text style={styles.auditAction}>{entry.action}</Text>
                  </View>
                  <Text style={styles.mutedText}>
                    {roleLabel(entry.actorRole)} · {entry.requestMethod} · HTTP {entry.statusCode}
                  </Text>
                  <Text style={styles.bodyText}>{entry.resource}</Text>
                  <Text style={styles.mutedText}>{entry.routePattern}</Text>
                  {entry.resourceId && <Text style={styles.mutedText}>Record: {entry.resourceId}</Text>}
                  <Text style={styles.mutedText}>
                    Fields: {entry.changedFields.length > 0
                      ? entry.changedFields.join(', ')
                      : 'No request fields'}
                  </Text>
                  <Text style={styles.mutedText}>{formatDate(entry.createdAt)}</Text>
                </View>
              ))}
            </View>
          )}
          {auditHasMore && (
            <Pressable
              accessibilityRole="button"
              disabled={isLoadingAudit}
              onPress={() => void loadAudit(false)}
              style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>
                {isLoadingAudit ? 'Loading…' : 'Load more'}
              </Text>
            </Pressable>
          )}
          {isLoadingAudit && auditLogs.length > 0 && <ActivityIndicator color={colors.primary} />}
        </View>
      ) : null}
    </View>
  );
}

const colors = {
  primary: '#123C91',
  text: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  surface: '#FFFFFF',
  red: '#D92D20',
  redSurface: '#FDEDEC',
  green: '#087443',
  greenSurface: '#E8F5EE',
};

const styles = StyleSheet.create({
  container: { gap: 16 },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tab: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  tabSelected: { backgroundColor: colors.primary },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  tabTextSelected: { color: colors.surface },
  section: {
    gap: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerCopy: { flex: 1, gap: 4 },
  sectionTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
  label: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 2 },
  mutedText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  bodyText: { color: colors.text, fontSize: 13, lineHeight: 20 },
  cardList: { gap: 10 },
  card: {
    gap: 8,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.surface,
  },
  unreadCard: { borderColor: colors.red, backgroundColor: colors.redSurface },
  cardTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.red },
  smallButton: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.background },
  smallButtonText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  inlineButton: { alignSelf: 'flex-start', paddingVertical: 5 },
  inlineButtonText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  outlineButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
  },
  outlineButtonText: { color: colors.primary, fontSize: 13, fontWeight: '800' },
  primaryButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  primaryButtonText: { color: colors.surface, fontSize: 14, fontWeight: '800' },
  disabledButton: { opacity: 0.45 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.background },
  choiceSelected: { backgroundColor: colors.primary },
  choiceText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  choiceTextSelected: { color: colors.surface },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: 13,
  },
  messageInput: { minHeight: 110 },
  recipientPanel: {
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  recipientList: { maxHeight: 260 },
  recipientRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  recipientCopy: { flex: 1, gap: 2 },
  loading: { minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: 10 },
  empty: { minHeight: 125, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 18, borderRadius: 12, backgroundColor: colors.background },
  emptyTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  auditAction: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    color: colors.green,
    backgroundColor: colors.greenSurface,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  notice: { padding: 12, borderRadius: 11, backgroundColor: colors.greenSurface },
  noticeText: { color: colors.green, fontSize: 13, fontWeight: '700' },
  error: { padding: 12, borderRadius: 11, backgroundColor: colors.redSurface },
  errorText: { color: colors.red, fontSize: 13, lineHeight: 19 },
});
