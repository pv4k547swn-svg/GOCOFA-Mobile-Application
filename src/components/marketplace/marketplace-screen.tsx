import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CloudinaryImageUploader } from '@/components/cloudinary-image-uploader';
import { CocoaPatternBackground } from '@/components/cocoa-pattern-background';
import { MarketplaceHeader } from '@/components/marketplace/marketplace-header';
import {
  AuthApiError,
  changePassword,
  getCurrentUser,
  updateProfilePhoto,
  updateUserProfile,
} from '@/lib/auth-api';
import {
  clearAuthSession,
  getAuthSession,
  getSignedInHomeRoute,
  saveAuthSession,
} from '@/lib/auth-session';
import {
  checkoutMarketplaceCart,
  getMarketplaceCart,
  getMarketplaceFavorites,
  getMarketplaceOrderHistory,
  getMarketplaceProducts,
  getMarketplaceTheme,
  markMarketplaceOrderHistoryRead,
  removeMarketplaceCartItem,
  setMarketplaceFavorite,
  setMarketplaceTheme,
  updateMarketplaceCartItem,
} from '@/lib/product-api';
import type {
  MarketplaceCartItem,
  MarketplaceOrderHistoryItem,
  MarketplaceOrderRequest,
  MarketplaceProduct,
  MarketplaceTheme,
} from '@/lib/product-api';
import type { AuthUser } from '@/lib/auth-api';
import type { CloudinaryImage } from '@/lib/cloudinary-api';
import { getCloudinaryImageUrl } from '@/lib/cloudinary-api';
import {
  getUserNotifications,
  markUserNotificationRead,
} from '@/lib/notification-api';
import type { UserNotification } from '@/lib/notification-api';

type MarketplaceTab = 'home' | 'favorites' | 'cart' | 'notifications' | 'settings';
type DateFilter = 'all' | 'latest' | 'yesterday' | 'this-week';
type MaterialDesignIconName = ComponentProps<typeof MaterialDesignIcons>['name'];

type Palette = {
  background: string;
  surface: string;
  raised: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  accent: string;
  accentSurface: string;
  success: string;
  successSurface: string;
  danger: string;
  dangerSurface: string;
  input: string;
};

const palettes: Record<MarketplaceTheme, Palette> = {
  dark: {
    background: '#0B1220',
    surface: '#111B2E',
    raised: '#18243A',
    text: '#F3F6FC',
    muted: '#A2AEC2',
    border: '#2A3850',
    primary: '#7FA8FF',
    accent: '#87D7AE',
    accentSurface: '#173A30',
    success: '#85E0B0',
    successSurface: '#173A30',
    danger: '#FF9A9A',
    dangerSurface: '#44252D',
    input: '#101A2B',
  },
  light: {
    background: '#F6F8FC',
    surface: '#FFFFFF',
    raised: '#F0F4FA',
    text: '#17243A',
    muted: '#68758A',
    border: '#D9E1ED',
    primary: '#123C91',
    accent: '#087443',
    accentSurface: '#E8F5EE',
    success: '#087443',
    successSurface: '#E8F5EE',
    danger: '#B42318',
    dangerSurface: '#FDEDEC',
    input: '#FFFFFF',
  },
};

const dateFilters: { id: DateFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'latest', label: 'Latest' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this-week', label: 'This week' },
];

const tabs: { id: MarketplaceTab; label: string; icon: MaterialDesignIconName }[] = [
  { id: 'home', label: 'Home', icon: 'home-variant-outline' },
  { id: 'favorites', label: 'Favourites', icon: 'heart-outline' },
  { id: 'cart', label: 'Cart', icon: 'cart-outline' },
  { id: 'notifications', label: 'Notifications', icon: 'bell-outline' },
  { id: 'settings', label: 'Settings', icon: 'cog-outline' },
];

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatOrderDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function dayStart(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function getMondayStart(date: Date) {
  const start = dayStart(date);
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  return start;
}

function isYesterday(createdAt: string, now: Date) {
  const date = new Date(createdAt);
  const yesterday = dayStart(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return date >= yesterday && date < dayStart(now);
}

function isThisWeek(createdAt: string, now: Date) {
  const date = new Date(createdAt);
  return date >= getMondayStart(now) && date <= now;
}

function getStyles(palette: Palette) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: palette.background },
    app: { flex: 1, width: '100%', maxWidth: 1000, alignSelf: 'center' },
    content: { flexGrow: 1, padding: 18, paddingBottom: 24, gap: 18 },
    intro: { gap: 5, paddingVertical: 2 },
    title: { color: palette.text, fontSize: 26, fontWeight: '900' },
    subtitle: { color: palette.muted, fontSize: 14, lineHeight: 20 },
    statePanel: {
      minHeight: 170,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      padding: 20,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      backgroundColor: palette.surface,
    },
    stateText: { color: palette.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    errorText: { color: palette.danger, fontSize: 13, lineHeight: 19 },
    retryText: { color: palette.primary, fontSize: 13, fontWeight: '700' },
    errorPanel: { padding: 12, borderRadius: 12, backgroundColor: palette.dangerSurface },
    successPanel: { gap: 5, padding: 13, borderRadius: 12, backgroundColor: palette.successSurface },
    successTitle: { color: palette.success, fontSize: 14, fontWeight: '800' },
    successText: { color: palette.text, fontSize: 12, lineHeight: 18 },
    catalogTools: { gap: 10 },
    searchBox: {
      minHeight: 46,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      backgroundColor: palette.input,
    },
    searchInput: { flex: 1, color: palette.text, fontSize: 14 },
    filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    filterLabel: { color: palette.text, fontSize: 13, fontWeight: '800' },
    filterToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
    filterToggleText: { color: palette.primary, fontSize: 12, fontWeight: '700' },
    dateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    dateChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: palette.raised },
    dateChipSelected: { backgroundColor: palette.primary },
    dateChipText: { color: palette.muted, fontSize: 12, fontWeight: '700' },
    dateChipTextSelected: { color: palette.background },
    locationFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    locationInput: {
      minWidth: 120,
      flex: 1,
      minHeight: 40,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      color: palette.text,
      backgroundColor: palette.input,
      fontSize: 12,
    },
    productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 13 },
    productCard: {
      width: '47%',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      backgroundColor: palette.surface,
    },
    photoWrap: { position: 'relative' },
    productPhoto: { width: '100%', height: 140, backgroundColor: palette.raised },
    favoriteButton: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: palette.background,
    },
    productCopy: { gap: 7, padding: 10 },
    cardHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 7 },
    productName: { flex: 1, color: palette.text, fontSize: 14, fontWeight: '800' },
    availableBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 12, backgroundColor: palette.successSurface },
    availableLabel: { color: palette.success, fontSize: 10, fontWeight: '800' },
    productCode: { color: palette.muted, fontSize: 10 },
    price: { color: palette.primary, fontSize: 14, fontWeight: '800' },
    quantity: { color: palette.text, fontSize: 11, fontWeight: '600' },
    originPanel: { gap: 3, marginTop: 3, padding: 8, borderRadius: 10, backgroundColor: palette.raised },
    originTitle: { color: palette.text, fontSize: 12, fontWeight: '800' },
    originText: { color: palette.muted, fontSize: 11, lineHeight: 16 },
    orderButton: {
      minHeight: 40,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderRadius: 9,
      backgroundColor: palette.primary,
    },
    orderButtonDisabled: { opacity: 0.5 },
    orderButtonText: { color: palette.background, fontSize: 12, fontWeight: '800', textAlign: 'center' },
    bottomNav: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      borderTopWidth: 1,
      borderTopColor: palette.border,
      backgroundColor: palette.surface,
    },
    tabButton: { minWidth: 64, flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 7 },
    tabButtonActive: { backgroundColor: palette.raised },
    tabLabel: { color: palette.muted, fontSize: 10, fontWeight: '600' },
    tabLabelActive: { color: palette.primary, fontWeight: '800' },
    notificationIconWrap: { position: 'relative', paddingHorizontal: 4, paddingTop: 2 },
    notificationBadge: {
      position: 'absolute',
      top: -5,
      right: -7,
      minWidth: 16,
      height: 16,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      borderRadius: 8,
      backgroundColor: '#D92D20',
    },
    notificationBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
    sectionHeading: { color: palette.text, fontSize: 20, fontWeight: '800' },
    orderHistoryList: { gap: 12 },
    orderHistoryCard: {
      gap: 9,
      padding: 13,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      backgroundColor: palette.surface,
    },
    orderHistoryCardUnread: { borderColor: '#D92D20', borderWidth: 1.5 },
    orderHistoryHeading: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 8,
    },
    orderHistoryProduct: { flex: 1, color: palette.text, fontSize: 15, fontWeight: '800' },
    orderStatusBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 },
    orderStatusPending: { backgroundColor: palette.raised },
    orderStatusConfirmed: { backgroundColor: palette.successSurface },
    orderStatusRejected: { backgroundColor: palette.dangerSurface },
    orderStatusCancelled: { backgroundColor: palette.raised },
    orderStatusText: { color: palette.muted, fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
    orderStatusConfirmedText: { color: palette.success },
    orderStatusRejectedText: { color: palette.danger },
    orderHistoryNumber: { color: palette.muted, fontSize: 11 },
    orderHistoryDetail: { color: palette.text, fontSize: 12 },
    orderHistoryDate: { color: palette.muted, fontSize: 11 },
    orderHistoryReason: { color: palette.danger, fontSize: 12, lineHeight: 17 },
    alertMessage: { color: palette.text, fontSize: 13, lineHeight: 19 },
    alertAction: { color: palette.primary, fontSize: 12, fontWeight: '800' },
    alertActionButton: { alignSelf: 'flex-start', paddingVertical: 6 },
    orderNewBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: '#D92D20',
    },
    orderNewBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
    cartList: { gap: 12 },
    cartCard: {
      flexDirection: 'row',
      gap: 11,
      padding: 10,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      backgroundColor: palette.surface,
    },
    cartPhoto: { width: 82, height: 82, borderRadius: 10, backgroundColor: palette.raised },
    cartDetails: { flex: 1, gap: 4 },
    cartProductName: { color: palette.text, fontSize: 14, fontWeight: '800' },
    cartDetail: { color: palette.muted, fontSize: 11 },
    cartControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 5 },
    quantityControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    quantityButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: palette.raised },
    quantityText: { color: palette.text, fontSize: 13, fontWeight: '800' },
    removeButton: { padding: 5 },
    totalPanel: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: palette.raised },
    totalLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    totalLabel: { color: palette.muted, fontSize: 13 },
    totalValue: { color: palette.text, fontSize: 16, fontWeight: '900' },
    checkoutButton: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: palette.accent,
    },
    checkoutButtonDisabled: { opacity: 0.55 },
    checkoutText: { color: palette.background, fontSize: 14, fontWeight: '800' },
    settingsSection: {
      gap: 12,
      padding: 15,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      backgroundColor: palette.surface,
    },
    sectionTitle: { color: palette.text, fontSize: 16, fontWeight: '800' },
    fieldLabel: { color: palette.muted, fontSize: 12, fontWeight: '700' },
    fieldInput: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      color: palette.text,
      backgroundColor: palette.input,
      fontSize: 14,
    },
    fieldGroup: { gap: 6 },
    editableFieldRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 46,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      backgroundColor: palette.input,
    },
    editableFieldInput: {
      flex: 1,
      minHeight: 42,
      padding: 0,
      color: palette.text,
      fontSize: 14,
    },
    editFieldButton: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 17,
      backgroundColor: palette.raised,
    },
    profilePhotoSection: {
      alignItems: 'center',
      gap: 8,
    },
    profilePhotoHint: {
      color: palette.muted,
      fontSize: 12,
      textAlign: 'center',
    },
    settingsActionButton: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      backgroundColor: palette.raised,
    },
    settingsActionText: {
      flex: 1,
      color: palette.text,
      fontSize: 14,
      fontWeight: '700',
    },
    backToSettings: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      paddingVertical: 6,
    },
    backToSettingsText: {
      color: palette.primary,
      fontSize: 14,
      fontWeight: '700',
    },
    saveButton: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      backgroundColor: palette.primary,
    },
    saveButtonText: { color: palette.background, fontSize: 13, fontWeight: '800' },
    themeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    themeLabel: { color: palette.text, fontSize: 14, fontWeight: '700' },
    signOutButton: {
      minHeight: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: 11,
      backgroundColor: palette.dangerSurface,
    },
    signOutText: { color: palette.danger, fontSize: 14, fontWeight: '800' },
    emptyTitle: { color: palette.text, fontSize: 15, fontWeight: '800' },
    mutedText: { color: palette.muted, fontSize: 12, lineHeight: 18 },
    loadingOverlay: { opacity: 0.6 },
  });
}

export function MarketplaceScreen() {
  const router = useRouter();
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [profile, setProfile] = useState<AuthUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cart, setCart] = useState<MarketplaceCartItem[]>([]);
  const [accountState, setAccountState] = useState<'checking' | 'guest' | 'user'>('checking');
  const [theme, setTheme] = useState<MarketplaceTheme>('dark');
  const [tab, setTab] = useState<MarketplaceTab>('home');
  const [dateFilter, setDateFilter] = useState<DateFilter>('latest');
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [chiefdomFilter, setChiefdomFilter] = useState('');
  const [communityFilter, setCommunityFilter] = useState('');
  const [areFiltersOpen, setAreFiltersOpen] = useState(false);
  const [fullNameInput, setFullNameInput] = useState('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [contactInput, setContactInput] = useState('');
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [isPasswordScreen, setIsPasswordScreen] = useState(false);
  const fullNameInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [currentPasswordForChange, setCurrentPasswordForChange] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [cartMessage, setCartMessage] = useState<string | null>(null);
  const [checkoutOrders, setCheckoutOrders] = useState<MarketplaceOrderRequest[]>([]);
  const [orderHistory, setOrderHistory] = useState<MarketplaceOrderHistoryItem[]>([]);
  const [unreadOrderCount, setUnreadOrderCount] = useState(0);
  const [alerts, setAlerts] = useState<UserNotification[]>([]);
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const [hasMoreAlerts, setHasMoreAlerts] = useState(false);
  const [isLoadingAlerts, setIsLoadingAlerts] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [isLoadingOrderHistory, setIsLoadingOrderHistory] = useState(false);
  const [hasLoadedOrderHistory, setHasLoadedOrderHistory] = useState(false);
  const [orderHistoryError, setOrderHistoryError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [favoriteBusyCode, setFavoriteBusyCode] = useState<string | null>(null);
  const [cartBusyCode, setCartBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alertOffsetRef = useRef(0);
  const styles = useMemo(() => getStyles(palettes[theme]), [theme]);
  const palette = palettes[theme];

  const loadProducts = useCallback(async () => {
    try {
      setProducts(await getMarketplaceProducts());
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Unable to load Marketplace products.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadOrderHistory = useCallback(async (markAsRead = false) => {
    if (!sessionToken) return;
    if (!hasLoadedOrderHistory) setIsLoadingOrderHistory(true);
    setOrderHistoryError(null);
    try {
      const history = await getMarketplaceOrderHistory(sessionToken);
      setOrderHistory(history.orders);
      setUnreadOrderCount(history.unreadCount);
      if (markAsRead && history.unreadCount > 0) {
        await markMarketplaceOrderHistoryRead(sessionToken);
        setOrderHistory((current) => current.map((order) => ({ ...order, isUnread: false })));
        setUnreadOrderCount(0);
      }
    } catch (historyError) {
      setOrderHistoryError(
        historyError instanceof Error
          ? historyError.message
          : 'Unable to load your order notifications.',
      );
    } finally {
      setIsLoadingOrderHistory(false);
      setHasLoadedOrderHistory(true);
    }
  }, [hasLoadedOrderHistory, sessionToken]);

  const loadAlerts = useCallback(async (reset = true) => {
    if (!sessionToken) return;
    const offset = reset ? 0 : alertOffsetRef.current;
    setIsLoadingAlerts(true);
    setAlertError(null);
    try {
      const page = await getUserNotifications(sessionToken, offset, 30);
      setAlerts((current) => reset ? page.notifications : [...current, ...page.notifications]);
      setUnreadAlertCount(page.unreadCount);
      setHasMoreAlerts(page.hasMore);
      alertOffsetRef.current = page.nextOffset;
    } catch (loadError) {
      setAlertError(
        loadError instanceof Error ? loadError.message : 'Unable to load your alerts.',
      );
    } finally {
      setIsLoadingAlerts(false);
    }
  }, [sessionToken]);

  const markAlertRead = useCallback(async (notification: UserNotification) => {
    if (!sessionToken || notification.readAt || busyAlertId === notification.id) return;
    setBusyAlertId(notification.id);
    setAlertError(null);
    try {
      const readAt = await markUserNotificationRead(sessionToken, notification.id);
      setAlerts((current) => current.map((item) =>
        item.id === notification.id ? { ...item, readAt } : item,
      ));
      setUnreadAlertCount((current) => Math.max(0, current - 1));
    } catch (readError) {
      setAlertError(
        readError instanceof Error ? readError.message : 'Unable to mark the alert as read.',
      );
    } finally {
      setBusyAlertId(null);
    }
  }, [busyAlertId, sessionToken]);

  const loadAccount = useCallback(async () => {
    setAccountState('checking');
    setAccountError(null);
    let verifiedUser = false;
    try {
      const session = await getAuthSession();
      if (!session) {
        setProfile(null);
        setSessionToken(null);
        setOrderHistory([]);
        setUnreadOrderCount(0);
        setAlerts([]);
        setUnreadAlertCount(0);
        alertOffsetRef.current = 0;
        setHasLoadedOrderHistory(false);
        setAccountState('guest');
        return;
      }

      let nextProfile: AuthUser;
      try {
        nextProfile = await getCurrentUser(session.token);
      } catch (profileError) {
        if (profileError instanceof AuthApiError && profileError.status === 401) {
          await clearAuthSession();
          setProfile(null);
          setSessionToken(null);
          setOrderHistory([]);
          setUnreadOrderCount(0);
          setAlerts([]);
          setUnreadAlertCount(0);
          alertOffsetRef.current = 0;
          setHasLoadedOrderHistory(false);
          setAccountState('guest');
          return;
        }
        throw profileError;
      }

      if (nextProfile.role !== 'user') {
        router.replace(getSignedInHomeRoute(nextProfile.role));
        return;
      }
      verifiedUser = true;
      setProfile(nextProfile);
      setFullNameInput(nextProfile.fullName);
      setContactInput(nextProfile.email ?? nextProfile.phone ?? '');
      setSessionToken(session.token);
      setAccountState('user');

      const [nextFavorites, nextCart, nextTheme] = await Promise.all([
        getMarketplaceFavorites(session.token),
        getMarketplaceCart(session.token),
        getMarketplaceTheme(session.token),
      ]);
      setFavorites(nextFavorites);
      setCart(nextCart);
      setTheme(nextTheme);
      try {
        const history = await getMarketplaceOrderHistory(session.token);
        setOrderHistory(history.orders);
        setUnreadOrderCount(history.unreadCount);
        setHasLoadedOrderHistory(true);
        setOrderHistoryError(null);
      } catch (historyError) {
        setOrderHistoryError(
          historyError instanceof Error
            ? historyError.message
            : 'Unable to load your order notifications.',
        );
        setHasLoadedOrderHistory(true);
      }
    } catch (accountLoadError) {
      setAccountError(
        accountLoadError instanceof Error
          ? accountLoadError.message
          : 'Unable to verify your account.',
      );
      if (!verifiedUser) setAccountState('guest');
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(loadProducts);
  }, [loadProducts]);

  useEffect(() => {
    void Promise.resolve().then(loadAccount);
  }, [loadAccount]);

  useEffect(() => {
    if (accountState !== 'user' || !sessionToken) return;
    void loadAlerts(true);
  }, [accountState, loadAlerts, sessionToken]);

  useEffect(() => {
    if (accountState !== 'user' || !sessionToken) return undefined;
    const timer = setInterval(() => {
      void loadOrderHistory(tab === 'notifications');
      void loadAlerts(true);
    }, 30_000);
    return () => clearInterval(timer);
  }, [accountState, loadAlerts, loadOrderHistory, sessionToken, tab]);

  useEffect(() => {
    if (isEditingName) fullNameInputRef.current?.focus();
  }, [isEditingName]);

  const visibleProducts = useMemo(() => {
    const now = new Date();
    const normalizedSearch = search.trim().toLowerCase();
    const normalizedDistrict = districtFilter.trim().toLowerCase();
    const normalizedChiefdom = chiefdomFilter.trim().toLowerCase();
    const normalizedCommunity = communityFilter.trim().toLowerCase();
    const catalog = tab === 'favorites'
      ? products.filter((product) => favorites.includes(product.productCode))
      : products;

    const filtered = catalog.filter((product) => {
      const searchableText = [
        product.name,
        product.productCode,
        product.originDistrict,
        product.originChiefdom,
        product.originCommunity,
      ].filter(Boolean).join(' ').toLowerCase();
      if (normalizedSearch && !searchableText.includes(normalizedSearch)) return false;
      if (
        normalizedDistrict &&
        !product.originDistrict?.toLowerCase().includes(normalizedDistrict)
      ) return false;
      if (
        normalizedChiefdom &&
        !product.originChiefdom?.toLowerCase().includes(normalizedChiefdom)
      ) return false;
      if (
        normalizedCommunity &&
        !product.originCommunity?.toLowerCase().includes(normalizedCommunity)
      ) return false;
      if (dateFilter === 'yesterday' && !isYesterday(product.createdAt, now)) return false;
      if (dateFilter === 'this-week' && !isThisWeek(product.createdAt, now)) return false;
      return true;
    });

    if (dateFilter === 'latest' || dateFilter === 'yesterday' || dateFilter === 'this-week') {
      filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return filtered;
  }, [
    chiefdomFilter,
    communityFilter,
    dateFilter,
    districtFilter,
    favorites,
    products,
    search,
    tab,
  ]);

  const persistSessionUser = async (updated: AuthUser) => {
    const authSession = await getAuthSession();
    if (!authSession) {
      router.replace('/');
      throw new Error('Your session expired. Sign in again to continue.');
    }
    const completeProfile: AuthUser = {
      ...updated,
      permissions: profile?.permissions ?? updated.permissions,
    };
    await saveAuthSession({ ...authSession, user: completeProfile });
    setProfile(completeProfile);
    setFullNameInput(completeProfile.fullName);
    setContactInput(completeProfile.email ?? completeProfile.phone ?? '');
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setAccountError(null);
    try {
      await clearAuthSession();
      setProfile(null);
      setSessionToken(null);
      setFavorites([]);
      setCart([]);
      setOrderHistory([]);
      setUnreadOrderCount(0);
      setAlerts([]);
      setUnreadAlertCount(0);
      alertOffsetRef.current = 0;
      setHasLoadedOrderHistory(false);
      setOrderHistoryError(null);
      setAccountState('guest');
      setTab('home');
      setIsPasswordScreen(false);
    } catch (signOutError) {
      setAccountError(
        signOutError instanceof Error ? signOutError.message : 'Unable to sign out.',
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleToggleFavorite = async (product: MarketplaceProduct) => {
    if (!sessionToken || accountState !== 'user') {
      router.push('/');
      return;
    }
    const isFavorite = favorites.includes(product.productCode);
    setFavoriteBusyCode(product.productCode);
    setError(null);
    try {
      await setMarketplaceFavorite(sessionToken, product.productCode, !isFavorite);
      setFavorites((current) =>
        isFavorite
          ? current.filter((productCode) => productCode !== product.productCode)
          : [...current, product.productCode],
      );
    } catch (favoriteError) {
      setError(
        favoriteError instanceof Error ? favoriteError.message : 'Unable to update favourites.',
      );
    } finally {
      setFavoriteBusyCode(null);
    }
  };

  const handleAddToCart = async (product: MarketplaceProduct) => {
    if (!sessionToken || accountState !== 'user') {
      router.push('/');
      return;
    }
    if (cart.some((item) => item.product.productCode === product.productCode)) {
      setTab('cart');
      return;
    }
    const initialQuantity = Math.min(1, product.quantityKg);
    if (initialQuantity <= 0) {
      setError('This cocoa listing is no longer available.');
      return;
    }
    setCartBusyCode(product.productCode);
    setError(null);
    try {
      setCart(await updateMarketplaceCartItem(
        sessionToken,
        product.productCode,
        Number(initialQuantity.toFixed(3)),
      ));
      setCartMessage(`${product.name} added to your cart.`);
    } catch (cartError) {
      setError(cartError instanceof Error ? cartError.message : 'Unable to add this product to cart.');
    } finally {
      setCartBusyCode(null);
    }
  };

  const handleCartQuantity = async (item: MarketplaceCartItem, delta: number) => {
    if (!sessionToken) return;
    const nextQuantity = Number(Math.min(
      item.product.quantityKg,
      Math.max(0, item.quantityKg + delta),
    ).toFixed(3));
    setCartBusyCode(item.product.productCode);
    setCartMessage(null);
    setError(null);
    try {
      if (nextQuantity === 0) {
        await removeMarketplaceCartItem(sessionToken, item.product.productCode);
        setCart((current) =>
          current.filter((entry) => entry.product.productCode !== item.product.productCode),
        );
      } else {
        setCart(await updateMarketplaceCartItem(
          sessionToken,
          item.product.productCode,
          nextQuantity,
        ));
      }
    } catch (cartError) {
      setError(cartError instanceof Error ? cartError.message : 'Unable to update your cart.');
    } finally {
      setCartBusyCode(null);
    }
  };

  const handleRemoveCartItem = async (productCode: string) => {
    if (!sessionToken) return;
    setCartBusyCode(productCode);
    setError(null);
    try {
      await removeMarketplaceCartItem(sessionToken, productCode);
      setCart((current) => current.filter((item) => item.product.productCode !== productCode));
    } catch (cartError) {
      setError(cartError instanceof Error ? cartError.message : 'Unable to remove this item.');
    } finally {
      setCartBusyCode(null);
    }
  };

  const handleCheckout = async () => {
    if (!sessionToken || cart.length === 0) return;
    setIsCheckingOut(true);
    setError(null);
    setCartMessage(null);
    setCheckoutOrders([]);
    try {
      const orders = await checkoutMarketplaceCart(sessionToken);
      setCheckoutOrders(orders);
      setCart([]);
      void loadOrderHistory();
      setCartMessage('Your order requests were submitted. Staff will confirm availability; no payment was taken and stock was not reserved.');
    } catch (checkoutError) {
      setError(
        checkoutError instanceof Error ? checkoutError.message : 'Unable to submit your order requests.',
      );
    } finally {
      setIsCheckingOut(false);
    }
  };

  const handleSaveName = async () => {
    if (!sessionToken || !profile || isSavingProfile) return;
    const fullName = fullNameInput.trim().replace(/\s+/g, ' ');
    if (!fullName) {
      setAccountError('Enter your full name.');
      return;
    }
    if (fullName === profile.fullName) {
      setFullNameInput(fullName);
      setIsEditingName(false);
      return;
    }
    setIsSavingProfile(true);
    setAccountError(null);
    setAccountMessage(null);
    try {
      const updatedProfile = await updateUserProfile(sessionToken, { fullName });
      await persistSessionUser(updatedProfile);
      setIsEditingName(false);
      setAccountMessage('Name updated.');
    } catch (saveError) {
      setAccountError(saveError instanceof Error ? saveError.message : 'Unable to update your name.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveContact = async () => {
    if (!sessionToken || !profile || !isEditingContact || isSavingProfile) return;
    const contact = contactInput.trim();
    const currentContact = profile.email ?? profile.phone ?? '';
    if (contact === currentContact) {
      setIsEditingContact(false);
      setCurrentPasswordInput('');
      return;
    }
    if (!currentPasswordInput) {
      setAccountError('Enter your current password to change your contact details.');
      return;
    }
    setIsSavingProfile(true);
    setAccountError(null);
    setAccountMessage(null);
    try {
      const updatedProfile = await updateUserProfile(sessionToken, {
        fullName: profile.fullName,
        contact: {
          method: profile.email !== null ? 'email' : 'phone',
          value: contact,
          currentPassword: currentPasswordInput,
        },
      });
      await persistSessionUser(updatedProfile);
      setCurrentPasswordInput('');
      setIsEditingContact(false);
      setAccountMessage('Contact details updated.');
    } catch (saveError) {
      setAccountError(
        saveError instanceof Error ? saveError.message : 'Unable to update your contact details.',
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleUploadProfilePhoto = async (image: CloudinaryImage) => {
    if (!sessionToken) return;
    const updatedProfile = await updateProfilePhoto(sessionToken, image);
    await persistSessionUser(updatedProfile);
    setAccountMessage('Profile photo updated.');
  };

  const handleChangePassword = async () => {
    if (!sessionToken) return;
    setAccountError(null);
    setAccountMessage(null);
    if (newPasswordInput !== confirmPasswordInput) {
      setAccountError('New password and confirmation do not match.');
      return;
    }
    setIsChangingPassword(true);
    try {
      await changePassword(sessionToken, currentPasswordForChange, newPasswordInput);
      setCurrentPasswordForChange('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setAccountMessage('Password updated.');
    } catch (passwordError) {
      setAccountError(passwordError instanceof Error ? passwordError.message : 'Unable to change password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleThemeChange = async () => {
    if (!sessionToken) return;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setAccountError(null);
    try {
      setTheme(await setMarketplaceTheme(sessionToken, nextTheme));
    } catch (themeError) {
      setAccountError(themeError instanceof Error ? themeError.message : 'Unable to save your theme preference.');
    }
  };

  const renderCatalogControls = () => (
    <View style={styles.catalogTools}>
      <View style={styles.searchBox}>
        <MaterialDesignIcons color={palette.muted} name="magnify" size={20} />
        <TextInput
          accessibilityLabel="Search cocoa listings"
          onChangeText={setSearch}
          placeholder="Search cocoa, district or community"
          placeholderTextColor={palette.muted}
          style={styles.searchInput}
          value={search}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={areFiltersOpen ? 'Hide origin filters' : 'Show origin filters'}
          onPress={() => setAreFiltersOpen((open) => !open)}
          style={styles.filterToggle}>
          <MaterialDesignIcons color={palette.primary} name="tune-variant" size={18} />
          <Text style={styles.filterToggleText}>Filter</Text>
        </Pressable>
      </View>
      <View style={styles.dateRow}>
        {dateFilters.map((filter) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: dateFilter === filter.id }}
            key={filter.id}
            onPress={() => setDateFilter(filter.id)}
            style={[styles.dateChip, dateFilter === filter.id && styles.dateChipSelected]}>
            <Text style={[styles.dateChipText, dateFilter === filter.id && styles.dateChipTextSelected]}>
              {filter.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {areFiltersOpen && (
        <View style={styles.locationFilters}>
          <TextInput
            accessibilityLabel="Filter by district"
            onChangeText={setDistrictFilter}
            placeholder="District"
            placeholderTextColor={palette.muted}
            style={styles.locationInput}
            value={districtFilter}
          />
          <TextInput
            accessibilityLabel="Filter by chiefdom"
            onChangeText={setChiefdomFilter}
            placeholder="Chiefdom"
            placeholderTextColor={palette.muted}
            style={styles.locationInput}
            value={chiefdomFilter}
          />
          <TextInput
            accessibilityLabel="Filter by community"
            onChangeText={setCommunityFilter}
            placeholder="Community"
            placeholderTextColor={palette.muted}
            style={styles.locationInput}
            value={communityFilter}
          />
        </View>
      )}
    </View>
  );

  const renderProductCard = (product: MarketplaceProduct) => {
    const isFavorite = favorites.includes(product.productCode);
    const isInCart = cart.some((item) => item.product.productCode === product.productCode);
    const isAdding = cartBusyCode === product.productCode;
    return (
      <View key={product.productCode} style={styles.productCard}>
        <View style={styles.photoWrap}>
          <Image
            accessibilityLabel={`${product.name} cocoa`}
            cachePolicy="memory-disk"
            contentFit="cover"
            source={{ uri: getCloudinaryImageUrl(product.photo.secureUrl, 800) }}
            style={styles.productPhoto}
            transition={150}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? `Remove ${product.name} from favourites` : `Add ${product.name} to favourites`}
            disabled={favoriteBusyCode === product.productCode}
            onPress={() => void handleToggleFavorite(product)}
            style={styles.favoriteButton}>
            <MaterialDesignIcons
              color={isFavorite ? palette.danger : palette.muted}
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={21}
            />
          </Pressable>
        </View>
        <View style={styles.productCopy}>
          <View style={styles.cardHeading}>
            <Text numberOfLines={2} style={styles.productName}>{product.name}</Text>
            <View style={styles.availableBadge}>
              <Text style={styles.availableLabel}>Available</Text>
            </View>
          </View>
          <Text style={styles.productCode}>{product.productCode}</Text>
          <Text style={styles.price}>{formatAmount(product.pricePerKg)} / kg</Text>
          <Text style={styles.quantity}>
            {product.quantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg available
          </Text>
          <View style={styles.originPanel}>
            <Text style={styles.originTitle}>Origin</Text>
            <Text style={styles.originText}>District: {product.originDistrict ?? 'Not recorded'}</Text>
            <Text style={styles.originText}>Chiefdom: {product.originChiefdom ?? 'Not recorded'}</Text>
            <Text style={styles.originText}>Community: {product.originCommunity ?? 'Not recorded'}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={isAdding || (!product.available && accountState === 'user')}
            onPress={() => void handleAddToCart(product)}
            style={[
              styles.orderButton,
              (isAdding || isInCart || (!product.available && accountState === 'user')) && styles.orderButtonDisabled,
            ]}>
            <Text style={styles.orderButtonText}>
              {accountState === 'guest'
                ? 'Sign in to order'
                : isAdding
                  ? 'Adding…'
                  : isInCart
                    ? 'In cart'
                    : 'Order'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const cartTotal = cart.reduce(
    (total, item) => total + item.quantityKg * item.product.pricePerKg,
    0,
  );
  const cartCount = cart.reduce((total, item) => total + item.quantityKg, 0);
  const unreadNotificationCount = unreadOrderCount + unreadAlertCount;
  const pageTitle =
    tab === 'settings'
      ? isPasswordScreen
        ? 'Change password'
        : 'Settings'
      : tab === 'notifications'
        ? 'Notifications'
      : tab === 'favorites'
        ? 'Your favourites'
        : tab === 'cart'
          ? 'Your cart'
          : 'Sierra Leone Cocoa';
  const pageSubtitle =
    tab === 'settings'
      ? isPasswordScreen
        ? 'Use your current password to set a new password.'
        : 'Manage your profile and Marketplace preferences.'
      : tab === 'notifications'
        ? 'Alerts for your account and the complete history of your orders.'
      : tab === 'favorites'
        ? 'Saved cocoa listings are kept with your account.'
        : tab === 'cart'
          ? 'Check quantities before sending your order requests.'
          : 'Verified cocoa listings from our farming communities.';

  return (
    <SafeAreaView style={styles.safeArea}>
      <CocoaPatternBackground
        tone={theme === 'dark' ? 'dark' : 'light'}
        variant="marketplace"
      />
      <View style={styles.app}>
        {tab === 'home' && (
          <MarketplaceHeader
            accountState={accountState}
            backgroundColor={palette.background}
            borderColor={palette.border}
            brandColor={palette.accent}
            onOpenSettings={() => setTab('settings')}
            primaryColor={palette.primary}
            profile={profile}
            raisedColor={palette.raised}
            textColor={palette.text}
          />
        )}

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}>
            <Text style={styles.title}>{pageTitle}</Text>
            <Text style={styles.subtitle}>{pageSubtitle}</Text>
          </View>

          {accountError && (
            <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
              <Text style={styles.errorText}>{accountError}</Text>
              <Pressable accessibilityRole="button" onPress={() => void loadAccount()}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          )}

          {accountMessage && tab === 'settings' && (
            <View accessibilityLiveRegion="polite" style={styles.successPanel}>
              <Text style={styles.successTitle}>{accountMessage}</Text>
            </View>
          )}

          {error && tab !== 'settings' && (
            <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {tab === 'home' || tab === 'favorites' ? (
            <>
              {renderCatalogControls()}
              {accountState === 'checking' ? (
                <View style={styles.statePanel}>
                  <ActivityIndicator color={palette.primary} size="large" />
                  <Text style={styles.stateText}>Checking account access…</Text>
                </View>
              ) : isLoading ? (
                <View style={styles.statePanel}>
                  <ActivityIndicator color={palette.primary} size="large" />
                  <Text style={styles.stateText}>Loading available cocoa…</Text>
                </View>
              ) : error && products.length === 0 ? (
                <View style={styles.statePanel}>
                  <Text style={styles.errorText}>{error}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setIsLoading(true);
                      void loadProducts();
                    }}>
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </View>
              ) : visibleProducts.length === 0 ? (
                <View style={styles.statePanel}>
                  <MaterialDesignIcons
                    color={palette.muted}
                    name={tab === 'favorites' ? 'heart-outline' : 'basket-outline'}
                    size={30}
                  />
                  <Text style={styles.emptyTitle}>
                    {tab === 'favorites'
                      ? 'No matching favourites'
                      : 'No cocoa matches these filters'}
                  </Text>
                  <Text style={styles.stateText}>
                    {tab === 'favorites'
                      ? 'Tap the heart on a listing to save it here.'
                      : 'Try a different search, date, district, chiefdom or community.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.productGrid}>
                  {visibleProducts.map(renderProductCard)}
                </View>
              )}
            </>
          ) : tab === 'notifications' ? (
            <View style={styles.orderHistoryList}>
              <View style={styles.orderHistoryHeading}>
                <Text style={styles.sectionHeading}>Official alerts</Text>
                {unreadAlertCount > 0 && (
                  <Text style={styles.alertAction}>
                    {unreadAlertCount} unread
                  </Text>
                )}
              </View>
              {alertError && (
                <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
                  <Text style={styles.errorText}>{alertError}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void loadAlerts(true)}>
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </View>
              )}
              {isLoadingAlerts && alerts.length === 0 ? (
                <View style={styles.statePanel}>
                  <ActivityIndicator color={palette.primary} size="large" />
                  <Text style={styles.stateText}>Loading your alerts…</Text>
                </View>
              ) : alerts.length === 0 ? (
                <View style={styles.statePanel}>
                  <MaterialDesignIcons color={palette.muted} name="bell-outline" size={30} />
                  <Text style={styles.emptyTitle}>No alerts yet</Text>
                  <Text style={styles.stateText}>Messages sent to your account will appear here.</Text>
                </View>
              ) : (
                alerts.map((notification) => (
                  <View
                    key={notification.id}
                    style={[
                      styles.orderHistoryCard,
                      !notification.readAt && styles.orderHistoryCardUnread,
                    ]}>
                    <View style={styles.orderHistoryHeading}>
                      <Text style={styles.orderHistoryProduct}>{notification.title}</Text>
                      {!notification.readAt && (
                        <View style={styles.orderNewBadge}>
                          <Text style={styles.orderNewBadgeText}>New</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.alertMessage}>{notification.message}</Text>
                    <Text style={styles.orderHistoryDate}>
                      From {notification.createdByName} · {formatOrderDate(notification.createdAt)}
                    </Text>
                    {!notification.readAt && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyAlertId === notification.id}
                        onPress={() => void markAlertRead(notification)}
                        style={styles.alertActionButton}>
                        <Text style={styles.alertAction}>
                          {busyAlertId === notification.id ? 'Saving…' : 'Mark as read'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                ))
              )}
              {hasMoreAlerts && (
                <Pressable
                  accessibilityRole="button"
                  disabled={isLoadingAlerts}
                  onPress={() => void loadAlerts(false)}
                  style={styles.orderButton}>
                  <Text style={styles.orderButtonText}>
                    {isLoadingAlerts ? 'Loading…' : 'Load more alerts'}
                  </Text>
                </Pressable>
              )}

              <Text style={styles.sectionHeading}>Order history</Text>
              {orderHistoryError && (
                <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
                  <Text style={styles.errorText}>{orderHistoryError}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void loadOrderHistory(true)}>
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </View>
              )}
              {isLoadingOrderHistory && orderHistory.length === 0 ? (
                <View style={styles.statePanel}>
                  <ActivityIndicator color={palette.primary} size="large" />
                  <Text style={styles.stateText}>Loading your order history…</Text>
                </View>
              ) : orderHistory.length === 0 ? (
                <View style={styles.statePanel}>
                  <MaterialDesignIcons color={palette.muted} name="clipboard-text-outline" size={30} />
                  <Text style={styles.emptyTitle}>No orders yet</Text>
                  <Text style={styles.stateText}>Orders and their status updates will appear here.</Text>
                </View>
              ) : (
                orderHistory.map((order) => {
                  const statusStyle =
                    order.status === 'confirmed'
                      ? styles.orderStatusConfirmed
                      : order.status === 'rejected'
                        ? styles.orderStatusRejected
                        : order.status === 'cancelled'
                          ? styles.orderStatusCancelled
                          : styles.orderStatusPending;
                  const statusTextStyle =
                    order.status === 'confirmed'
                      ? styles.orderStatusConfirmedText
                      : order.status === 'rejected'
                        ? styles.orderStatusRejectedText
                        : undefined;
                  return (
                    <View
                      key={order.orderNumber}
                      style={[
                        styles.orderHistoryCard,
                        order.isUnread && styles.orderHistoryCardUnread,
                      ]}>
                      {order.isUnread && (
                        <View style={styles.orderNewBadge}>
                          <Text style={styles.orderNewBadgeText}>New update</Text>
                        </View>
                      )}
                      <View style={styles.orderHistoryHeading}>
                        <Text numberOfLines={2} style={styles.orderHistoryProduct}>
                          {order.productName}
                        </Text>
                        <View style={[styles.orderStatusBadge, statusStyle]}>
                          <Text style={[styles.orderStatusText, statusTextStyle]}>
                            {order.status}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.orderHistoryNumber}>{order.orderNumber}</Text>
                      <Text style={styles.orderHistoryDetail}>
                        {order.quantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg
                        {' · '}{formatAmount(order.pricePerKg)} / kg
                      </Text>
                      <Text style={styles.orderHistoryDetail}>
                        Total: {formatAmount(order.totalCost)}
                      </Text>
                      <Text style={styles.orderHistoryDate}>
                        Ordered {formatOrderDate(order.createdAt)}
                      </Text>
                      {order.reviewedAt && (
                        <Text style={styles.orderHistoryDate}>
                          Updated {formatOrderDate(order.reviewedAt)}
                        </Text>
                      )}
                      {order.rejectionReason && (
                        <Text style={styles.orderHistoryReason}>
                          Reason: {order.rejectionReason}
                        </Text>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          ) : tab === 'cart' ? (
            <View style={styles.cartList}>
              {cartMessage && (
                <View accessibilityLiveRegion="polite" style={styles.successPanel}>
                  <Text style={styles.successTitle}>{cartMessage}</Text>
                  {checkoutOrders.length > 0 && checkoutOrders.map((order) => (
                    <Text key={order.orderNumber} style={styles.successText}>
                      {order.orderNumber} · {order.productName}
                    </Text>
                  ))}
                </View>
              )}
              {cart.length === 0 ? (
                <View style={styles.statePanel}>
                  <MaterialDesignIcons color={palette.muted} name="cart-outline" size={30} />
                  <Text style={styles.emptyTitle}>Your cart is empty</Text>
                  <Text style={styles.stateText}>Browse cocoa and tap Order to add a listing.</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setTab('home')}
                    style={styles.orderButton}>
                    <Text style={styles.orderButtonText}>Browse cocoa</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {cart.map((item) => {
                    const code = item.product.productCode;
                    const isBusy = cartBusyCode === code;
                    const unavailable =
                      !item.product.available || item.quantityKg > item.product.quantityKg;
                    return (
                      <View key={code} style={styles.cartCard}>
                        <Image
                          accessibilityLabel={`${item.product.name} cocoa`}
                          cachePolicy="memory-disk"
                          contentFit="cover"
                          source={{ uri: getCloudinaryImageUrl(item.product.photo.secureUrl, 320) }}
                          style={styles.cartPhoto}
                          transition={150}
                        />
                        <View style={styles.cartDetails}>
                          <Text numberOfLines={1} style={styles.cartProductName}>{item.product.name}</Text>
                          <Text style={styles.cartDetail}>{formatAmount(item.product.pricePerKg)} / kg</Text>
                          {unavailable && <Text style={styles.errorText}>Stock changed — adjust or remove this item.</Text>}
                          <View style={styles.cartControls}>
                            <View style={styles.quantityControls}>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Reduce ${item.product.name} quantity`}
                                disabled={isBusy}
                                onPress={() => void handleCartQuantity(item, -1)}
                                style={styles.quantityButton}>
                                <MaterialDesignIcons color={palette.text} name="minus" size={16} />
                              </Pressable>
                              <Text style={styles.quantityText}>
                                {item.quantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg
                              </Text>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Increase ${item.product.name} quantity`}
                                disabled={isBusy || item.quantityKg >= item.product.quantityKg}
                                onPress={() => void handleCartQuantity(item, 1)}
                                style={styles.quantityButton}>
                                <MaterialDesignIcons color={palette.text} name="plus" size={16} />
                              </Pressable>
                            </View>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${item.product.name} from cart`}
                              disabled={isBusy}
                              onPress={() => void handleRemoveCartItem(code)}
                              style={styles.removeButton}>
                              <MaterialDesignIcons color={palette.danger} name="delete-outline" size={20} />
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                  <View style={styles.totalPanel}>
                    <View style={styles.totalLine}>
                      <Text style={styles.totalLabel}>Quantity</Text>
                      <Text style={styles.totalLabel}>{cartCount.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg</Text>
                    </View>
                    <View style={styles.totalLine}>
                      <Text style={styles.totalLabel}>Estimated total</Text>
                      <Text style={styles.totalValue}>{formatAmount(cartTotal)}</Text>
                    </View>
                    <Text style={styles.mutedText}>
                      No payment is taken and stock is not reserved while your request is pending.
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isCheckingOut || cart.some((item) =>
                      !item.product.available || item.quantityKg > item.product.quantityKg,
                    )}
                    onPress={() => void handleCheckout()}
                    style={[
                      styles.checkoutButton,
                      (isCheckingOut || cart.some((item) =>
                        !item.product.available || item.quantityKg > item.product.quantityKg,
                      )) && styles.checkoutButtonDisabled,
                    ]}>
                    {isCheckingOut ? (
                      <ActivityIndicator color={palette.background} />
                    ) : (
                      <Text style={styles.checkoutText}>Submit order requests</Text>
                    )}
                  </Pressable>
                </>
              )}
            </View>
          ) : isPasswordScreen ? (
            <View style={styles.cartList}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIsPasswordScreen(false);
                  setAccountError(null);
                  setAccountMessage(null);
                }}
                style={styles.backToSettings}>
                <MaterialDesignIcons color={palette.primary} name="arrow-left" size={20} />
                <Text style={styles.backToSettingsText}>Back to settings</Text>
              </Pressable>
              <View style={styles.settingsSection}>
                <Text style={styles.sectionTitle}>Update password</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Current password</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="current-password"
                    onChangeText={setCurrentPasswordForChange}
                    secureTextEntry
                    style={styles.fieldInput}
                    value={currentPasswordForChange}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>New password</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="new-password"
                    onChangeText={setNewPasswordInput}
                    secureTextEntry
                    style={styles.fieldInput}
                    value={newPasswordInput}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Confirm new password</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="new-password"
                    onChangeText={setConfirmPasswordInput}
                    secureTextEntry
                    style={styles.fieldInput}
                    value={confirmPasswordInput}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={isChangingPassword}
                  onPress={() => void handleChangePassword()}
                  style={[styles.saveButton, isChangingPassword && styles.orderButtonDisabled]}>
                  {isChangingPassword ? (
                    <ActivityIndicator color={palette.background} />
                  ) : (
                    <Text style={styles.saveButtonText}>Update password</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.cartList}>
              <View style={styles.settingsSection}>
                <Text style={styles.sectionTitle}>Appearance</Text>
                <View style={styles.themeRow}>
                  <Text style={styles.themeLabel}>{theme === 'dark' ? 'Dark mode is on' : 'Light mode is on'}</Text>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: theme === 'dark' }}
                    onPress={() => void handleThemeChange()}
                    style={styles.filterToggle}>
                    <MaterialDesignIcons
                      color={palette.primary}
                      name={theme === 'dark' ? 'weather-night' : 'white-balance-sunny'}
                      size={22}
                    />
                    <Text style={styles.filterToggleText}>Switch to {theme === 'dark' ? 'light' : 'dark'}</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.settingsSection}>
                <Text style={styles.sectionTitle}>Profile</Text>
                {sessionToken && (
                  <View style={styles.profilePhotoSection}>
                    <CloudinaryImageUploader
                      imageUrl={profile?.profilePhoto?.secureUrl ? getCloudinaryImageUrl(profile.profilePhoto.secureUrl, 512) : undefined}
                      onUploaded={handleUploadProfilePhoto}
                      scope="profile"
                      token={sessionToken}
                      variant="avatar"
                    />
                    <Text style={styles.profilePhotoHint}>Tap the edit icon to choose or take a photo.</Text>
                  </View>
                )}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full name</Text>
                  <View style={styles.editableFieldRow}>
                    <TextInput
                      autoCapitalize="words"
                      editable={isEditingName && !isSavingProfile}
                      ref={fullNameInputRef}
                      onBlur={() => {
                        if (isEditingName) void handleSaveName();
                      }}
                      onChangeText={setFullNameInput}
                      onSubmitEditing={() => void handleSaveName()}
                      returnKeyType="done"
                      style={styles.editableFieldInput}
                      value={fullNameInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isEditingName ? 'Save name' : 'Edit name'}
                      disabled={isSavingProfile}
                      onPress={() => {
                        setAccountError(null);
                        if (isEditingName) {
                          void handleSaveName();
                        } else {
                          setIsEditingName(true);
                        }
                      }}
                      style={styles.editFieldButton}>
                      {isSavingProfile && isEditingName ? (
                        <ActivityIndicator color={palette.primary} size="small" />
                      ) : (
                        <MaterialDesignIcons
                          color={palette.primary}
                          name={isEditingName ? 'check' : 'pencil-outline'}
                          size={19}
                        />
                      )}
                    </Pressable>
                  </View>
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>{profile?.email ? 'Email address' : 'Phone number'}</Text>
                  <View style={styles.editableFieldRow}>
                    <TextInput
                      autoCapitalize="none"
                      editable={isEditingContact && !isSavingProfile}
                      keyboardType={profile?.email ? 'email-address' : 'phone-pad'}
                      onBlur={() => {
                        if (currentPasswordInput) void handleSaveContact();
                      }}
                      onChangeText={setContactInput}
                      onSubmitEditing={() => {
                        if (currentPasswordInput) void handleSaveContact();
                      }}
                      returnKeyType="done"
                      style={styles.editableFieldInput}
                      value={contactInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isEditingContact ? 'Save contact details' : 'Edit contact details'}
                      disabled={isSavingProfile}
                      onPress={() => {
                        setAccountError(null);
                        if (isEditingContact) {
                          void handleSaveContact();
                        } else {
                          setIsEditingContact(true);
                        }
                      }}
                      style={styles.editFieldButton}>
                      {isSavingProfile && isEditingContact ? (
                        <ActivityIndicator color={palette.primary} size="small" />
                      ) : (
                        <MaterialDesignIcons
                          color={palette.primary}
                          name={isEditingContact ? 'check' : 'pencil-outline'}
                          size={19}
                        />
                      )}
                    </Pressable>
                  </View>
                </View>
                {isEditingContact && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Current password to change contact</Text>
                    <TextInput
                      autoCapitalize="none"
                      autoComplete="current-password"
                      onBlur={() => void handleSaveContact()}
                      onChangeText={setCurrentPasswordInput}
                      onSubmitEditing={() => void handleSaveContact()}
                      returnKeyType="done"
                      secureTextEntry
                      style={styles.fieldInput}
                      value={currentPasswordInput}
                    />
                  </View>
                )}
              </View>

              <View style={styles.settingsSection}>
                <Text style={styles.sectionTitle}>Account</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setIsPasswordScreen(true);
                    setAccountError(null);
                    setAccountMessage(null);
                  }}
                  style={styles.settingsActionButton}>
                  <Text style={styles.settingsActionText}>Change password</Text>
                  <MaterialDesignIcons color={palette.muted} name="chevron-right" size={21} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSigningOut}
                  onPress={() => void handleSignOut()}
                  style={styles.signOutButton}>
                  <MaterialDesignIcons color={palette.danger} name="logout" size={20} />
                  <Text style={styles.signOutText}>{isSigningOut ? 'Signing out…' : 'Sign out'}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>

        {accountState === 'user' && (
          <View style={styles.bottomNav}>
            {tabs.map((item) => {
              const isSelected = tab === item.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    item.id === 'notifications' && unreadNotificationCount > 0
                      ? `Notifications, ${unreadNotificationCount} unread updates`
                      : item.label
                  }
                  accessibilityState={{ selected: isSelected }}
                  key={item.id}
                  onPress={() => {
                    setTab(item.id);
                    setIsPasswordScreen(false);
                    setError(null);
                    setAccountError(null);
                    if (item.id !== 'cart') setCartMessage(null);
                    if (item.id === 'notifications') {
                      void loadOrderHistory(true);
                      void loadAlerts(true);
                    }
                  }}
                  style={[styles.tabButton, isSelected && styles.tabButtonActive]}>
                  {item.id === 'notifications' ? (
                    <View style={styles.notificationIconWrap}>
                      <MaterialDesignIcons
                        color={isSelected ? palette.primary : palette.muted}
                        name={item.icon}
                        size={22}
                      />
                      {unreadNotificationCount > 0 && (
                        <View style={styles.notificationBadge}>
                          <Text style={styles.notificationBadgeText}>
                            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                          </Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <MaterialDesignIcons
                      color={isSelected ? palette.primary : palette.muted}
                      name={item.icon}
                      size={22}
                    />
                  )}
                  <Text
                    numberOfLines={1}
                    style={[styles.tabLabel, isSelected && styles.tabLabelActive]}>
                    {item.id === 'cart' && cartCount > 0
                      ? `${item.label} (${cartCount.toLocaleString(undefined, { maximumFractionDigits: 3 })})`
                      : item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
