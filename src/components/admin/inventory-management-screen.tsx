import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { getCloudinaryImageUrl } from '@/lib/cloudinary-api';
import { getInventoryReceipts } from '@/lib/inventory-api';
import type { InventoryReceipt } from '@/lib/inventory-api';
import type { CocoaMobileMoneyProvider, CocoaPaymentMethod } from '@/lib/cocoa-purchasing-api';
import { generateCocoaReceiptPdf } from '@/lib/cocoa-receipt-pdf';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  white: '#FFFFFF',
  green: '#087443',
  paleGreen: '#E8F5EE',
  paleBlue: '#EEF3FB',
  red: '#B42318',
};

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

function formatPaymentMethod(
  method: CocoaPaymentMethod | null,
  provider: CocoaMobileMoneyProvider | null,
) {
  if (method === 'mobile_money') {
    return provider === 'africell'
      ? 'Mobile Money · Africell'
      : provider === 'orange'
        ? 'Mobile Money · Orange'
        : 'Mobile Money';
  }
  if (method === 'cash') return 'Cash';
  if (method === 'bank') return 'Bank';
  return 'Not recorded';
}

export function InventoryManagementScreen({ token }: { token: string }) {
  const [receipts, setReceipts] = useState<InventoryReceipt[]>([]);
  const [totalQuantityKg, setTotalQuantityKg] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [generatingReceiptId, setGeneratingReceiptId] = useState<string | null>(null);
  const [receiptPdfError, setReceiptPdfError] = useState<{ id: string; message: string } | null>(null);

  const loadInventory = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const inventory = await getInventoryReceipts(token);
      setReceipts(inventory.receipts);
      setTotalQuantityKg(inventory.totalQuantityKg);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load inventory.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [token]);

  const saveReceiptPdf = async (receipt: InventoryReceipt) => {
    setGeneratingReceiptId(receipt.id);
    setReceiptPdfError(null);
    try {
      await generateCocoaReceiptPdf({
        ...receipt,
        verifiedAt: receipt.receivedAt,
      });
    } catch (pdfError) {
      setReceiptPdfError({
        id: receipt.id,
        message: pdfError instanceof Error ? pdfError.message : 'Unable to generate the receipt PDF.',
      });
    } finally {
      setGeneratingReceiptId(null);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => loadInventory());
  }, [loadInventory]);

  return (
    <View style={styles.container}>
      <View style={styles.summaryCard}>
        <View style={styles.summaryIcon}>
          <MaterialDesignIcons color={colors.green} name="warehouse" size={24} />
        </View>
        <View style={styles.summaryCopy}>
          <Text style={styles.summaryLabel}>Verified cocoa stock</Text>
          <Text style={styles.summaryValue}>
            {totalQuantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg
          </Text>
          <Text style={styles.summaryMeta}>{receipts.length} verified purchase receipts</Text>
        </View>
      </View>

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadInventory(true)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
      ) : receipts.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialDesignIcons color={colors.muted} name="package-variant-closed" size={32} />
          <Text style={styles.emptyTitle}>No verified cocoa in inventory</Text>
          <Text style={styles.emptyDescription}>
            Cocoa appears here automatically after an administrator verifies a purchase.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.receiptList}
          refreshControl={
            <RefreshControl
              onRefresh={() => void loadInventory(true)}
              refreshing={isRefreshing}
              tintColor={colors.blue}
            />
          }>
          {receipts.map((receipt) => (
            <View key={receipt.id} style={styles.receiptCard}>
              <View style={styles.receiptHeader}>
                <View style={styles.headerCopy}>
                  <Text style={styles.transactionId}>{receipt.transactionId}</Text>
                  <Text style={styles.receiptNumber}>Receipt {receipt.receiptNumber}</Text>
                  <Text style={styles.farmerName}>{receipt.farmerName}</Text>
                </View>
                <View style={styles.verifiedBadge}>
                  <Text style={styles.verifiedLabel}>Verified</Text>
                </View>
              </View>
              <View style={styles.receiptDetails}>
                <Text style={styles.detailText}>
                  Farm: {receipt.farmCode ?? 'Not linked'}
                </Text>
                <Text style={styles.detailText}>
                  Received: {receipt.quantityKg.toLocaleString()} kg
                </Text>
                <Text style={styles.detailText}>
                  Cost: {formatAmount(receipt.totalCost)} ({formatAmount(receipt.costPerKg)} / kg)
                </Text>
                <Text style={styles.detailText}>
                  Payment: {formatPaymentMethod(receipt.paymentMethod, receipt.paymentProvider)}
                </Text>
                <Text style={styles.detailText}>
                  Location: {receipt.latitude !== null && receipt.longitude !== null
                    ? `${receipt.latitude.toFixed(5)}, ${receipt.longitude.toFixed(5)}`
                    : 'Not captured'}
                </Text>
                <Text style={styles.timestamp}>
                  Verified {formatTimestamp(receipt.receivedAt)}
                </Text>
                <Text style={styles.timestamp}>
                  Receipt recorded {formatTimestamp(receipt.createdAt)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={generatingReceiptId !== null}
                onPress={() => void saveReceiptPdf(receipt)}
                style={[styles.pdfButton, generatingReceiptId === receipt.id && styles.disabledButton]}>
                {generatingReceiptId === receipt.id
                  ? <ActivityIndicator color={colors.blue} size="small" />
                  : <MaterialDesignIcons color={colors.blue} name="file-pdf-box" size={19} />}
                <Text style={styles.pdfButtonText}>
                  {generatingReceiptId === receipt.id ? 'Preparing PDF…' : 'Save receipt as PDF'}
                </Text>
              </Pressable>
              {receiptPdfError?.id === receipt.id && (
                <Text accessibilityLiveRegion="polite" style={styles.pdfError}>
                  {receiptPdfError.message}
                </Text>
              )}
              {receipt.paymentProof && (
                <View style={styles.paymentProof}>
                  <Text style={styles.detailText}>Payment proof</Text>
                  <Image
                    accessibilityLabel="Payment proof"
                    source={{ uri: getCloudinaryImageUrl(receipt.paymentProof.secureUrl, 800) }}
                    style={styles.inventoryPhoto}
                  />
                </View>
              )}
              <ScrollView horizontal contentContainerStyle={styles.photoStrip} showsHorizontalScrollIndicator={false}>
                {receipt.photos.map((photo) => (
                  <Image
                    accessibilityLabel="Verified cocoa purchase photo"
                    key={photo.publicId}
                    source={{ uri: getCloudinaryImageUrl(photo.secureUrl, 800) }}
                    style={styles.inventoryPhoto}
                  />
                ))}
              </ScrollView>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  summaryIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.paleGreen,
  },
  summaryCopy: { flex: 1, gap: 2 },
  summaryLabel: { color: colors.muted, fontSize: 13 },
  summaryValue: { color: colors.dark, fontSize: 22, fontWeight: '800' },
  summaryMeta: { color: colors.green, fontSize: 12, fontWeight: '700' },
  loading: { minHeight: 160, alignItems: 'center', justifyContent: 'center' },
  errorPanel: { gap: 6, padding: 13, borderRadius: 12, backgroundColor: '#FDEDEC' },
  errorText: { color: colors.red, fontSize: 13, lineHeight: 19 },
  retryText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  emptyTitle: { color: colors.dark, fontSize: 16, fontWeight: '700' },
  emptyDescription: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  receiptList: { gap: 11, paddingBottom: 14 },
  receiptCard: {
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: colors.white,
  },
  receiptHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  headerCopy: { flex: 1, gap: 4 },
  transactionId: { color: colors.blue, fontSize: 15, fontWeight: '800' },
  receiptNumber: { color: colors.green, fontSize: 12, fontWeight: '700' },
  farmerName: { color: colors.dark, fontSize: 14, fontWeight: '700' },
  verifiedBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.paleGreen },
  verifiedLabel: { color: colors.green, fontSize: 11, fontWeight: '800' },
  receiptDetails: { gap: 5, padding: 11, borderRadius: 11, backgroundColor: colors.paleBlue },
  pdfButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  pdfButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  pdfError: { color: colors.red, fontSize: 12, lineHeight: 17 },
  disabledButton: { opacity: 0.55 },
  paymentProof: { gap: 6 },
  detailText: { color: colors.dark, fontSize: 12, lineHeight: 18 },
  timestamp: { color: colors.muted, fontSize: 11 },
  photoStrip: { gap: 7 },
  inventoryPhoto: { width: 52, height: 52, borderRadius: 8, backgroundColor: colors.paleBlue },
});
