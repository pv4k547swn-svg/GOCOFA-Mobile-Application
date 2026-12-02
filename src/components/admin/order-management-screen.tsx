import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import {
  getMarketplaceOrderRequests,
  reviewMarketplaceOrder,
} from '@/lib/product-api';
import type { MarketplaceOrderRecord } from '@/lib/product-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#087443',
  red: '#B42318',
};

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusLabel(status: MarketplaceOrderRecord['status']) {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'rejected') return 'Rejected';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending review';
}

export function OrderManagementScreen({
  token,
  canReview,
}: {
  token: string;
  canReview: boolean;
}) {
  const [orders, setOrders] = useState<MarketplaceOrderRecord[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeOrderNumber, setActiveOrderNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    setError(null);
    try {
      setOrders(await getMarketplaceOrderRequests(token));
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Unable to load Marketplace orders.',
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOrders());
  }, [loadOrders]);

  const handleReview = async (
    order: MarketplaceOrderRecord,
    status: 'confirmed' | 'rejected',
  ) => {
    const rejectionReason = rejectionReasons[order.orderNumber]?.trim();
    if (status === 'rejected' && !rejectionReason) {
      setError('Enter a reason before rejecting an order.');
      return;
    }
    setActiveOrderNumber(order.orderNumber);
    setError(null);
    try {
      const updatedOrder = await reviewMarketplaceOrder(
        token,
        order.orderNumber,
        status,
        status === 'rejected' ? rejectionReason : undefined,
      );
      setOrders((current) =>
        current.map((item) =>
          item.orderNumber === updatedOrder.orderNumber ? updatedOrder : item,
        ),
      );
      setRejectionReasons((current) => {
        const next = { ...current };
        delete next[order.orderNumber];
        return next;
      });
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : 'Unable to review this Marketplace order.',
      );
    } finally {
      setActiveOrderNumber(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headingRow}>
        <View>
          <Text style={styles.heading}>Marketplace orders</Text>
          <Text style={styles.description}>
            Review customer requests. Confirming checks and deducts available stock.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh Marketplace orders"
          disabled={isRefreshing}
          onPress={() => void loadOrders(true)}
          style={styles.refreshButton}>
          <MaterialDesignIcons color={colors.blue} name="refresh" size={22} />
        </Pressable>
      </View>

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {isLoading ? (
        <View style={styles.statePanel}>
          <ActivityIndicator color={colors.blue} size="large" />
          <Text style={styles.stateText}>Loading Marketplace orders…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.orderList}
          refreshControl={
            <RefreshControl
              onRefresh={() => void loadOrders(true)}
              refreshing={isRefreshing}
              tintColor={colors.blue}
            />
          }>
          {orders.length === 0 ? (
            <View style={styles.statePanel}>
              <MaterialDesignIcons color={colors.muted} name="clipboard-list-outline" size={30} />
              <Text style={styles.emptyTitle}>No order requests yet</Text>
              <Text style={styles.stateText}>
                New registered-customer requests will appear here.
              </Text>
            </View>
          ) : (
            orders.map((order) => {
              const isSubmitting = activeOrderNumber === order.orderNumber;
              return (
                <View key={order.orderNumber} style={styles.orderCard}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeading}>
                      <Text style={styles.orderNumber}>{order.orderNumber}</Text>
                      <Text
                        style={[
                          styles.status,
                          order.status === 'confirmed' && styles.confirmedStatus,
                          order.status === 'rejected' && styles.rejectedStatus,
                        ]}>
                        {statusLabel(order.status)}
                      </Text>
                    </View>
                    <Text style={styles.submittedAt}>{formatTimestamp(order.createdAt)}</Text>
                  </View>

                  <View style={styles.productPanel}>
                    <Text style={styles.productName}>{order.productName}</Text>
                    <Text style={styles.detailText}>Product {order.productCode}</Text>
                    <Text style={styles.detailText}>
                      {order.quantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg
                      {'  ·  '}
                      {formatAmount(order.pricePerKg)} / kg
                    </Text>
                    <Text style={styles.total}>{formatAmount(order.totalCost)}</Text>
                  </View>

                  <Text style={styles.sectionLabel}>Customer</Text>
                  <Text style={styles.buyerName}>{order.buyerName}</Text>
                  {order.buyerEmail && <Text style={styles.detailText}>{order.buyerEmail}</Text>}
                  {order.buyerPhone && <Text style={styles.detailText}>{order.buyerPhone}</Text>}

                  {order.status === 'pending' && canReview && (
                    <View style={styles.reviewPanel}>
                      <TextInput
                        accessibilityLabel={`Rejection reason for ${order.orderNumber}`}
                        editable={!isSubmitting}
                        multiline
                        onChangeText={(value) =>
                          setRejectionReasons((current) => ({
                            ...current,
                            [order.orderNumber]: value,
                          }))
                        }
                        placeholder="Reason if rejecting this request"
                        placeholderTextColor={colors.muted}
                        style={styles.reasonInput}
                        value={rejectionReasons[order.orderNumber] ?? ''}
                      />
                      <View style={styles.actionRow}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={activeOrderNumber !== null}
                          onPress={() => void handleReview(order, 'confirmed')}
                          style={[
                            styles.confirmButton,
                            activeOrderNumber !== null && styles.disabledButton,
                          ]}>
                          {isSubmitting ? (
                            <ActivityIndicator color={colors.white} size="small" />
                          ) : (
                            <Text style={styles.confirmButtonText}>Confirm order</Text>
                          )}
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={activeOrderNumber !== null}
                          onPress={() => void handleReview(order, 'rejected')}
                          style={[
                            styles.rejectButton,
                            activeOrderNumber !== null && styles.disabledButton,
                          ]}>
                          <Text style={styles.rejectButtonText}>Reject</Text>
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {order.reviewedAt && (
                    <View style={styles.reviewedPanel}>
                      <Text style={styles.detailText}>
                        Reviewed {formatTimestamp(order.reviewedAt)}
                        {order.reviewedByName ? ` by ${order.reviewedByName}` : ''}
                      </Text>
                      {order.rejectionReason && (
                        <Text style={styles.rejectionReason}>{order.rejectionReason}</Text>
                      )}
                    </View>
                  )}
                  {order.status === 'pending' && !canReview && (
                    <Text style={styles.stateText}>You can view but not review this request.</Text>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heading: {
    color: colors.dark,
    fontSize: 20,
    fontWeight: '700',
  },
  description: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  refreshButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorPanel: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF3F2',
  },
  errorText: {
    color: colors.red,
    fontSize: 14,
    lineHeight: 20,
  },
  statePanel: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  stateText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  orderList: {
    gap: 12,
    paddingBottom: 24,
  },
  orderCard: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  cardHeader: {
    gap: 6,
  },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  orderNumber: {
    flex: 1,
    color: colors.dark,
    fontSize: 15,
    fontWeight: '700',
  },
  status: {
    color: '#8A5A00',
    fontSize: 12,
    fontWeight: '700',
  },
  confirmedStatus: {
    color: colors.green,
  },
  rejectedStatus: {
    color: colors.red,
  },
  submittedAt: {
    color: colors.muted,
    fontSize: 12,
  },
  productPanel: {
    gap: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  productName: {
    color: colors.dark,
    fontSize: 15,
    fontWeight: '700',
  },
  detailText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  total: {
    marginTop: 3,
    color: colors.blue,
    fontSize: 16,
    fontWeight: '700',
  },
  sectionLabel: {
    marginBottom: -8,
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  buyerName: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '600',
  },
  reviewPanel: {
    gap: 10,
    marginTop: 2,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  reasonInput: {
    minHeight: 48,
    maxHeight: 100,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.dark,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmButton: {
    minHeight: 44,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.green,
  },
  confirmButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  rejectButton: {
    minHeight: 44,
    minWidth: 88,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#FEF3F2',
  },
  rejectButtonText: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  reviewedPanel: {
    gap: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rejectionReason: {
    color: colors.red,
    fontSize: 13,
    lineHeight: 19,
  },
});
