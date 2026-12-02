import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import {
  getAdminCustomerOrders,
  getAdminCustomers,
} from '@/lib/admin-api';
import type { AdminCustomer, AdminCustomerOrder } from '@/lib/admin-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#087443',
  amber: '#9A5B00',
  red: '#B42318',
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function orderStatusLabel(status: AdminCustomerOrder['status']) {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'rejected') return 'Rejected';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending review';
}

export function CustomerManagementScreen({ token }: { token: string }) {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);
  const [orders, setOrders] = useState<AdminCustomerOrder[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const loadCustomers = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    setError(null);
    try {
      setCustomers(await getAdminCustomers(token));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Unable to load Marketplace customers.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadCustomers());
  }, [loadCustomers]);

  const visibleCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter((customer) =>
      [customer.fullName, customer.email, customer.phone].some((value) =>
        value?.toLowerCase().includes(query),
      ),
    );
  }, [customers, search]);

  const customersWithOrders = customers.filter((customer) => customer.totalOrders > 0).length;
  const pendingOrders = customers.reduce(
    (count, customer) => count + customer.pendingOrders,
    0,
  );

  const openCustomerOrders = async (customer: AdminCustomer) => {
    setSelectedCustomer(customer);
    setOrders([]);
    setOrdersError(null);
    setIsLoadingOrders(true);
    try {
      setOrders(await getAdminCustomerOrders(token, customer.id));
    } catch (loadError) {
      setOrdersError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load this customer’s order history.',
      );
    } finally {
      setIsLoadingOrders(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        {selectedCustomer ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setSelectedCustomer(null);
              setOrdersError(null);
            }}
            style={styles.backButton}>
            <MaterialDesignIcons color={colors.blue} name="chevron-left" size={20} />
            <Text style={styles.backLabel}>All customers</Text>
          </Pressable>
        ) : (
          <Text style={styles.sectionHeading}>Marketplace customers</Text>
        )}
        {!selectedCustomer && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh customer directory"
            disabled={isRefreshing}
            onPress={() => void loadCustomers(true)}
            style={styles.refreshButton}>
            {isRefreshing ? (
              <ActivityIndicator color={colors.blue} size="small" />
            ) : (
              <MaterialDesignIcons color={colors.blue} name="refresh" size={21} />
            )}
          </Pressable>
        )}
      </View>

      <Text style={styles.description}>
        Registered Marketplace accounts and the order requests linked to each customer.
      </Text>

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadCustomers()}>
            <Text style={styles.retryLabel}>Try again</Text>
          </Pressable>
        </View>
      )}

      {selectedCustomer ? (
        <View style={styles.detailView}>
          <View style={styles.customerDetailCard}>
            <View style={styles.customerAvatar}>
              <MaterialDesignIcons color={colors.blue} name="account-outline" size={25} />
            </View>
            <View style={styles.customerDetailCopy}>
              <Text style={styles.customerName}>{selectedCustomer.fullName}</Text>
              {selectedCustomer.email && (
                <Text style={styles.contactText}>{selectedCustomer.email}</Text>
              )}
              {selectedCustomer.phone && (
                <Text style={styles.contactText}>{selectedCustomer.phone}</Text>
              )}
              <Text style={styles.registeredText}>
                Registered {formatDate(selectedCustomer.createdAt)}
              </Text>
            </View>
          </View>
          <Text style={styles.sectionHeading}>Order history · {orders.length}</Text>
          {ordersError && (
            <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
              <Text style={styles.errorText}>{ordersError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void openCustomerOrders(selectedCustomer)}>
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            </View>
          )}
          {isLoadingOrders ? (
            <View style={styles.statePanel}>
              <ActivityIndicator color={colors.blue} size="large" />
              <Text style={styles.stateText}>Loading order history…</Text>
            </View>
          ) : ordersError ? null : orders.length === 0 ? (
            <View style={styles.statePanel}>
              <MaterialDesignIcons color={colors.muted} name="clipboard-list-outline" size={28} />
              <Text style={styles.emptyTitle}>No orders yet</Text>
              <Text style={styles.stateText}>
                Orders placed by this customer will appear here.
              </Text>
            </View>
          ) : (
            <View style={styles.orderList}>
              {orders.map((order) => (
                <View key={order.orderNumber} style={styles.orderCard}>
                  <View style={styles.orderHeader}>
                    <View style={styles.orderTitleGroup}>
                      <Text style={styles.orderNumber}>{order.orderNumber}</Text>
                      <Text
                        style={[
                          styles.orderStatus,
                          order.status === 'confirmed' && styles.confirmedStatus,
                          order.status === 'rejected' && styles.rejectedStatus,
                          order.status === 'pending' && styles.pendingStatus,
                        ]}>
                        {orderStatusLabel(order.status)}
                      </Text>
                    </View>
                    <Text style={styles.orderDate}>{formatTimestamp(order.createdAt)}</Text>
                  </View>
                  <Text style={styles.productName}>{order.productName}</Text>
                  <Text style={styles.productDetails}>
                    {order.productCode} · {order.quantityKg.toLocaleString(undefined, {
                      maximumFractionDigits: 3,
                    })} kg
                  </Text>
                  <Text style={styles.productDetails}>
                    {formatAmount(order.pricePerKg)} / kg
                  </Text>
                  <Text style={styles.orderTotal}>{formatAmount(order.totalCost)}</Text>
                  {order.rejectionReason && (
                    <Text style={styles.rejectionReason}>
                      Reason: {order.rejectionReason}
                    </Text>
                  )}
                  {order.reviewedAt && (
                    <Text style={styles.reviewedText}>
                      Reviewed {formatTimestamp(order.reviewedAt)}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        <>
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{customers.length.toLocaleString()}</Text>
              <Text style={styles.statLabel}>Customers</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{customersWithOrders.toLocaleString()}</Text>
              <Text style={styles.statLabel}>With orders</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{pendingOrders.toLocaleString()}</Text>
              <Text style={styles.statLabel}>Pending requests</Text>
            </View>
          </View>

          <TextInput
            accessibilityLabel="Search customers"
            autoCapitalize="none"
            onChangeText={setSearch}
            placeholder="Search by name, email or phone"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            style={styles.searchInput}
            value={search}
          />

          {isLoading ? (
            <View style={styles.statePanel}>
              <ActivityIndicator color={colors.blue} size="large" />
              <Text style={styles.stateText}>Loading customers…</Text>
            </View>
          ) : error ? null : customers.length === 0 ? (
            <View style={styles.statePanel}>
              <MaterialDesignIcons color={colors.muted} name="account-group-outline" size={30} />
              <Text style={styles.emptyTitle}>No Marketplace customers yet</Text>
              <Text style={styles.stateText}>
                Registered customer accounts will appear here automatically.
              </Text>
            </View>
          ) : visibleCustomers.length === 0 ? (
            <View style={styles.statePanel}>
              <Text style={styles.emptyTitle}>No matching customers</Text>
              <Text style={styles.stateText}>Try a different name, email or phone number.</Text>
            </View>
          ) : (
            <View style={styles.customerList}>
              {visibleCustomers.map((customer) => (
                <View key={customer.id} style={styles.customerCard}>
                  <View style={styles.customerCardHeader}>
                    <View style={styles.customerAvatar}>
                      <MaterialDesignIcons color={colors.blue} name="account-outline" size={23} />
                    </View>
                    <View style={styles.customerCopy}>
                      <Text numberOfLines={1} style={styles.customerName}>
                        {customer.fullName}
                      </Text>
                      <Text numberOfLines={1} style={styles.contactText}>
                        {customer.email ?? customer.phone ?? 'No contact details'}
                      </Text>
                      {customer.email && customer.phone && (
                        <Text numberOfLines={1} style={styles.contactText}>{customer.phone}</Text>
                      )}
                    </View>
                    <Text style={styles.orderCount}>
                      {customer.totalOrders} {customer.totalOrders === 1 ? 'order' : 'orders'}
                    </Text>
                  </View>
                  <View style={styles.customerMetrics}>
                    <Text style={styles.metricText}>
                      {customer.pendingOrders} pending
                    </Text>
                    <Text style={styles.metricText}>
                      {customer.confirmedOrders} confirmed
                    </Text>
                    <Text style={styles.metricText}>
                      {customer.rejectedOrders} rejected
                    </Text>
                    <Text style={styles.metricText}>
                      {customer.cancelledOrders} cancelled
                    </Text>
                  </View>
                  <Text style={styles.registeredText}>
                    {customer.lastOrderAt
                      ? `Last order ${formatDate(customer.lastOrderAt)}`
                      : `Registered ${formatDate(customer.createdAt)}`}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View ${customer.fullName}'s order history`}
                    onPress={() => void openCustomerOrders(customer)}
                    style={styles.historyButton}>
                    <MaterialDesignIcons color={colors.blue} name="history" size={18} />
                    <Text style={styles.historyButtonLabel}>View order history</Text>
                    <MaterialDesignIcons color={colors.blue} name="chevron-right" size={18} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    marginBottom: 22,
  },
  toolbar: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeading: {
    color: colors.dark,
    fontSize: 18,
    fontWeight: '700',
  },
  backButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -8,
    paddingHorizontal: 6,
  },
  backLabel: {
    color: colors.blue,
    fontSize: 14,
    fontWeight: '700',
  },
  refreshButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  errorPanel: {
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F4C7C3',
    backgroundColor: '#FFF4F2',
  },
  errorText: {
    color: colors.red,
    fontSize: 13,
    lineHeight: 19,
  },
  retryLabel: {
    color: colors.blue,
    fontSize: 13,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    minHeight: 82,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.white,
  },
  statValue: {
    color: colors.dark,
    fontSize: 22,
    fontWeight: '800',
  },
  statLabel: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  searchInput: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 14,
  },
  statePanel: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  stateText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyTitle: {
    color: colors.dark,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  customerList: {
    gap: 11,
  },
  customerCard: {
    gap: 11,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  customerCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  customerAvatar: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#EAF0FC',
  },
  customerCopy: {
    flex: 1,
    gap: 2,
  },
  customerName: {
    color: colors.dark,
    fontSize: 15,
    fontWeight: '700',
  },
  contactText: {
    color: colors.muted,
    fontSize: 12,
  },
  orderCount: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  customerMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metricText: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: colors.background,
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  registeredText: {
    color: colors.muted,
    fontSize: 11,
  },
  historyButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    borderRadius: 11,
    backgroundColor: '#F0F4FC',
  },
  historyButtonLabel: {
    flex: 1,
    color: colors.blue,
    fontSize: 13,
    fontWeight: '700',
  },
  detailView: {
    gap: 13,
  },
  customerDetailCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  customerDetailCopy: {
    flex: 1,
    gap: 4,
  },
  orderList: {
    gap: 11,
  },
  orderCard: {
    gap: 7,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  orderHeader: {
    gap: 4,
  },
  orderTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orderNumber: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '800',
  },
  orderStatus: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: colors.background,
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  confirmedStatus: {
    backgroundColor: '#E8F5EE',
    color: colors.green,
  },
  rejectedStatus: {
    backgroundColor: '#FFF0EE',
    color: colors.red,
  },
  pendingStatus: {
    backgroundColor: '#FFF5E5',
    color: colors.amber,
  },
  orderDate: {
    color: colors.muted,
    fontSize: 11,
  },
  productName: {
    marginTop: 2,
    color: colors.dark,
    fontSize: 15,
    fontWeight: '700',
  },
  productDetails: {
    color: colors.muted,
    fontSize: 12,
  },
  orderTotal: {
    color: colors.blue,
    fontSize: 16,
    fontWeight: '800',
  },
  rejectionReason: {
    color: colors.red,
    fontSize: 12,
    lineHeight: 18,
  },
  reviewedText: {
    color: colors.muted,
    fontSize: 11,
  },
});
