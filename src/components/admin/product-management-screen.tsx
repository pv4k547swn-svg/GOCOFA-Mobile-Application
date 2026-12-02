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
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { CloudinaryImageUploader } from '@/components/cloudinary-image-uploader';
import { getCloudinaryImageUrl, type CloudinaryImage } from '@/lib/cloudinary-api';
import { OfflineMutationQueuedError } from '@/lib/offline-client';
import {
  createProduct,
  getProductInventorySources,
  getProducts,
  updateProductAvailability,
  updateProductVerification,
} from '@/lib/product-api';
import type {
  ProductInventorySource,
  ProductRecord,
} from '@/lib/product-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#087443',
  paleGreen: '#E8F5EE',
  paleBlue: '#EEF3FB',
  red: '#B42318',
  paleRed: '#FDEDEC',
};

type ProductManagementScreenProps = {
  token: string;
  canCreate: boolean;
  canUpdate: boolean;
  canReadInventory: boolean;
  isAdmin: boolean;
};

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusLabel(status: ProductRecord['verificationStatus']) {
  if (status === 'verified') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  return 'Pending verification';
}

export function ProductManagementScreen({
  token,
  canCreate,
  canUpdate,
  canReadInventory,
  isAdmin,
}: ProductManagementScreenProps) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [sources, setSources] = useState<ProductInventorySource[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [pricePerKg, setPricePerKg] = useState('');
  const [available, setAvailable] = useState(true);
  const [photo, setPhoto] = useState<Pick<CloudinaryImage, 'secureUrl' | 'publicId'> | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [rejectingProductId, setRejectingProductId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewingProductId, setReviewingProductId] = useState<string | null>(null);
  const [availabilityProductId, setAvailabilityProductId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<{ productId: string; message: string } | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const selectedSource = sources.find((source) => source.receiptId === selectedSourceId) ?? null;

  const loadSources = useCallback(async () => {
    if (!canCreate || !canReadInventory) return;
    setSourceError(null);
    try {
      setSources(await getProductInventorySources(token));
    } catch (loadError) {
      setSourceError(
        loadError instanceof Error ? loadError.message : 'Unable to load inventory sources.',
      );
    }
  }, [canCreate, canReadInventory, token]);

  const loadProducts = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    try {
      setProducts(await getProducts(token));
      setError(null);
      await loadSources();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load products.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [loadSources, token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadProducts());
  }, [loadProducts]);

  const chooseSource = (source: ProductInventorySource | null) => {
    setSelectedSourceId(source?.receiptId ?? null);
    setPhoto(source?.photo ?? null);
    if (source) setQuantityKg(source.availableQuantityKg.toFixed(3));
    setFormError(null);
  };

  const resetForm = () => {
    setName('');
    setQuantityKg('');
    setPricePerKg('');
    setAvailable(true);
    setPhoto(null);
    setSelectedSourceId(null);
    setFormError(null);
    setIsFormOpen(false);
  };

  const submitProduct = async () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter a product name.');
      return;
    }
    if (!quantityKg.trim() || !Number.isFinite(Number(quantityKg)) || Number(quantityKg) <= 0) {
      setFormError('Enter a quantity greater than zero.');
      return;
    }
    if (!pricePerKg.trim() || !Number.isFinite(Number(pricePerKg)) || Number(pricePerKg) <= 0) {
      setFormError('Enter a price per kilogram greater than zero.');
      return;
    }
    if (!selectedSource && !photo) {
      setFormError('Upload a product photo or select a verified inventory source.');
      return;
    }
    if (selectedSource && Number(quantityKg) > selectedSource.availableQuantityKg) {
      setFormError(
        `This inventory source has only ${selectedSource.availableQuantityKg.toFixed(3)} kg available.`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const product = await createProduct(token, {
        name: name.trim(),
        sourceReceiptId: selectedSource?.receiptId ?? null,
        quantityKg,
        pricePerKg,
        available,
        photo: selectedSource ? null : photo,
      });
      setProducts((current) => [product, ...current.filter((item) => item.id !== product.id)]);
      resetForm();
      await loadSources();
    } catch (submitError) {
      if (submitError instanceof OfflineMutationQueuedError) {
        setFormError(null);
        resetForm();
        return;
      }
      setFormError(
        submitError instanceof Error ? submitError.message : 'Unable to submit the product.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const reviewProduct = async (
    product: ProductRecord,
    status: 'verified' | 'rejected',
  ) => {
    if (status === 'rejected' && !rejectionReason.trim()) {
      setReviewError({ productId: product.id, message: 'Enter a reason for rejecting this product.' });
      return;
    }
    setReviewingProductId(product.id);
    setReviewError(null);
    try {
      const reviewed = await updateProductVerification(
        token,
        product.id,
        status,
        status === 'rejected' ? rejectionReason : undefined,
      );
      setProducts((current) => current.map((item) => item.id === reviewed.id ? reviewed : item));
      setRejectingProductId(null);
      setRejectionReason('');
      await loadSources();
    } catch (reviewError) {
      setReviewError({
        productId: product.id,
        message: reviewError instanceof Error ? reviewError.message : 'Unable to review this product.',
      });
    } finally {
      setReviewingProductId(null);
    }
  };

  const toggleAvailability = async (product: ProductRecord) => {
    setAvailabilityProductId(product.id);
    setError(null);
    try {
      const updated = await updateProductAvailability(token, product.id, !product.available);
      setProducts((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update availability.');
    } finally {
      setAvailabilityProductId(null);
    }
  };

  return (
    <View style={styles.container}>
      {canCreate && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <View style={styles.formHeadingCopy}>
              <Text style={styles.sectionTitle}>Add a cocoa product</Text>
              <Text style={styles.mutedText}>
                Product IDs are generated automatically. New products are sent for admin verification.
              </Text>
            </View>
            {!isFormOpen && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsFormOpen(true)}
                style={styles.addButton}>
                <MaterialDesignIcons color={colors.white} name="plus" size={18} />
                <Text style={styles.addButtonText}>Add product</Text>
              </Pressable>
            )}
          </View>

          {isFormOpen && (
            <View style={styles.form}>
              <Text style={styles.fieldLabel}>Inventory source (optional)</Text>
              <Text style={styles.helpText}>
                Selecting a verified purchase fills in its cocoa photo and origin. The requested quantity is reserved until the submission is rejected.
              </Text>
              {canReadInventory ? (
                <>
                  {sourceError && (
                    <Text accessibilityLiveRegion="polite" style={styles.errorText}>
                      {sourceError}
                    </Text>
                  )}
                  <ScrollView nestedScrollEnabled style={styles.sourceList}>
                    {sources.map((source) => (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedSourceId === source.receiptId }}
                        key={source.receiptId}
                        onPress={() => chooseSource(source)}
                        style={[
                          styles.sourceOption,
                          selectedSourceId === source.receiptId && styles.sourceOptionSelected,
                        ]}>
                        <Image source={{ uri: getCloudinaryImageUrl(source.photo.secureUrl, 320) }} style={styles.sourcePhoto} />
                        <View style={styles.sourceCopy}>
                          <Text style={styles.sourceName}>{source.receiptNumber}</Text>
                          <Text style={styles.helpText}>
                            {source.farmerName} · {source.availableQuantityKg.toFixed(3)} kg available
                          </Text>
                          <Text style={styles.helpText}>
                            {source.district ?? 'District not recorded'} · {source.chiefdom} · {source.community}
                          </Text>
                        </View>
                        <MaterialDesignIcons
                          color={selectedSourceId === source.receiptId ? colors.green : colors.muted}
                          name={selectedSourceId === source.receiptId ? 'check-circle' : 'circle-outline'}
                          size={20}
                        />
                      </Pressable>
                    ))}
                    {sources.length === 0 && !sourceError && (
                      <Text style={styles.helpText}>No unallocated verified inventory is available.</Text>
                    )}
                  </ScrollView>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => chooseSource(null)}
                    style={styles.manualButton}>
                    <Text style={styles.manualButtonText}>
                      {selectedSource ? 'Use a new product photo instead' : 'Add manually without an inventory source'}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.helpText}>
                  Inventory sourcing requires Inventory Management read permission. You can still add a product manually.
                </Text>
              )}

              {selectedSource && (
                <View style={styles.selectedSource}>
                  <Image source={{ uri: getCloudinaryImageUrl(selectedSource.photo.secureUrl, 320) }} style={styles.selectedPhoto} />
                  <View style={styles.selectedSourceCopy}>
                    <Text style={styles.sourceName}>Source: {selectedSource.receiptNumber}</Text>
                    <Text style={styles.helpText}>Farmer: {selectedSource.farmerName}</Text>
                    <Text style={styles.helpText}>
                      Origin: {selectedSource.district ?? 'District not recorded'}, {selectedSource.chiefdom}, {selectedSource.community}
                    </Text>
                  </View>
                </View>
              )}

              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Product name</Text>
                <TextInput
                  autoCapitalize="words"
                  maxLength={120}
                  onChangeText={setName}
                  placeholder="For example, Grade A cocoa beans"
                  style={styles.input}
                  value={name}
                />
              </View>

              <View style={styles.twoColumns}>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Quantity (kg)</Text>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={setQuantityKg}
                    placeholder="0.000"
                    style={styles.input}
                    value={quantityKg}
                  />
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Price per kg (Le)</Text>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={setPricePerKg}
                    placeholder="0.00"
                    style={styles.input}
                    value={pricePerKg}
                  />
                </View>
              </View>

              {!selectedSource && (
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Product photo</Text>
                  <CloudinaryImageUploader
                    label="Upload product photo"
                    onUploaded={(image) => setPhoto({
                      secureUrl: image.secureUrl,
                      publicId: image.publicId,
                    })}
                    scope="product"
                    token={token}
                  />
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: available }}
                onPress={() => setAvailable((value) => !value)}
                style={styles.availabilityToggle}>
                <MaterialDesignIcons
                  color={available ? colors.green : colors.muted}
                  name={available ? 'check-circle' : 'close-circle-outline'}
                  size={21}
                />
                <Text style={styles.availabilityText}>
                  {available ? 'Available for the Marketplace when approved' : 'Mark unavailable'}
                </Text>
              </Pressable>

              {formError && (
                <Text accessibilityLiveRegion="polite" style={styles.errorText}>{formError}</Text>
              )}
              <View style={styles.formActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={resetForm}
                  style={styles.cancelButton}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSubmitting}
                  onPress={() => void submitProduct()}
                  style={[styles.submitButton, isSubmitting && styles.disabledButton]}>
                  {isSubmitting
                    ? <ActivityIndicator color={colors.white} size="small" />
                    : <MaterialDesignIcons color={colors.white} name="send" size={17} />}
                  <Text style={styles.submitButtonText}>
                    {isSubmitting ? 'Submitting…' : 'Submit for verification'}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadProducts(true)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
      ) : products.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialDesignIcons color={colors.muted} name="package-variant-closed" size={32} />
          <Text style={styles.sectionTitle}>No products have been submitted</Text>
          <Text style={styles.helpText}>Products will appear here for tracking and verification.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.productList}
          refreshControl={
            <RefreshControl
              onRefresh={() => void loadProducts(true)}
              refreshing={isRefreshing}
              tintColor={colors.blue}
            />
          }>
          {products.map((product) => (
            <View key={product.id} style={styles.productCard}>
              <Image source={{ uri: getCloudinaryImageUrl(product.photo.secureUrl, 320) }} style={styles.productPhoto} />
              <View style={styles.productContent}>
                <View style={styles.productHeading}>
                  <View style={styles.productTitleGroup}>
                    <Text style={styles.productCode}>{product.productCode}</Text>
                    <Text style={styles.productName}>{product.name}</Text>
                  </View>
                  <View style={[
                    styles.statusBadge,
                    product.verificationStatus === 'verified'
                      ? styles.approvedBadge
                      : product.verificationStatus === 'rejected'
                        ? styles.rejectedBadge
                        : styles.pendingBadge,
                  ]}>
                    <Text style={[
                      styles.statusLabel,
                      product.verificationStatus === 'verified'
                        ? styles.approvedLabel
                        : product.verificationStatus === 'rejected'
                          ? styles.rejectedLabel
                          : styles.pendingLabel,
                    ]}>
                      {statusLabel(product.verificationStatus)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.productMeta}>
                  {product.quantityKg.toLocaleString(undefined, { maximumFractionDigits: 3 })} kg · {formatAmount(product.pricePerKg)} / kg
                </Text>
                <Text style={styles.productMeta}>
                  Submitted: {new Date(product.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.productMeta}>
                  Availability: {product.available ? 'Available' : 'Unavailable'}
                </Text>
                {product.sourceReceiptNumber && (
                  <Text style={styles.productMeta}>Inventory source: {product.sourceReceiptNumber}</Text>
                )}
                <Text style={styles.productMeta}>
                  Origin: {product.originDistrict ?? 'District not recorded'} · {product.originChiefdom ?? 'Chiefdom not recorded'} · {product.originCommunity ?? 'Community not recorded'}
                </Text>
                {product.verificationStatus === 'rejected' && product.rejectionReason && (
                  <View style={styles.rejectionPanel}>
                    <Text style={styles.rejectionText}>{product.rejectionReason}</Text>
                  </View>
                )}

                {isAdmin && product.verificationStatus === 'pending' && (
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={reviewingProductId !== null}
                      onPress={() => void reviewProduct(product, 'verified')}
                      style={styles.approveButton}>
                      {reviewingProductId === product.id
                        ? <ActivityIndicator color={colors.white} size="small" />
                        : <Text style={styles.actionButtonText}>Approve and publish</Text>}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={reviewingProductId !== null}
                      onPress={() => {
                        setRejectingProductId((current) => current === product.id ? null : product.id);
                        setReviewError(null);
                      }}
                      style={styles.rejectButton}>
                      <Text style={styles.rejectButtonText}>Reject</Text>
                    </Pressable>
                  </View>
                )}

                {rejectingProductId === product.id && isAdmin && (
                  <View style={styles.rejectForm}>
                    <TextInput
                      maxLength={1000}
                      multiline
                      onChangeText={setRejectionReason}
                      placeholder="Reason for rejection"
                      style={[styles.input, styles.multilineInput]}
                      value={rejectionReason}
                    />
                    {reviewError?.productId === product.id && (
                      <Text accessibilityLiveRegion="polite" style={styles.errorText}>
                        {reviewError.message}
                      </Text>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      disabled={reviewingProductId !== null}
                      onPress={() => void reviewProduct(product, 'rejected')}
                      style={styles.rejectButton}>
                      <Text style={styles.rejectButtonText}>
                        {reviewingProductId === product.id ? 'Submitting…' : 'Submit rejection'}
                      </Text>
                    </Pressable>
                  </View>
                )}

                {reviewError?.productId === product.id && rejectingProductId !== product.id && (
                  <Text accessibilityLiveRegion="polite" style={styles.errorText}>
                    {reviewError.message}
                  </Text>
                )}

                {canUpdate && product.verificationStatus === 'verified' && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={availabilityProductId !== null}
                    onPress={() => void toggleAvailability(product)}
                    style={styles.availabilityButton}>
                    {availabilityProductId === product.id
                      ? <ActivityIndicator color={colors.blue} size="small" />
                      : <Text style={styles.availabilityButtonText}>
                          {product.available ? 'Mark unavailable' : 'Make available'}
                        </Text>}
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 13 },
  formCard: {
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  formHeadingCopy: { flex: 1, gap: 4 },
  sectionTitle: { color: colors.dark, fontSize: 16, fontWeight: '800' },
  mutedText: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  addButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.blue,
  },
  addButtonText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  form: { gap: 11 },
  field: { flex: 1, gap: 6 },
  fieldLabel: { color: colors.dark, fontSize: 13, fontWeight: '700' },
  helpText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  input: {
    minHeight: 44,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 13,
  },
  sourceList: { maxHeight: 205, borderWidth: 1, borderColor: colors.border, borderRadius: 11 },
  sourceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sourceOptionSelected: { backgroundColor: colors.paleGreen },
  sourcePhoto: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.paleBlue },
  sourceCopy: { flex: 1, gap: 2 },
  sourceName: { color: colors.dark, fontSize: 12, fontWeight: '800' },
  manualButton: { alignSelf: 'flex-start', paddingVertical: 5 },
  manualButtonText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  selectedSource: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 11,
    backgroundColor: colors.paleGreen,
  },
  selectedPhoto: { width: 68, height: 68, borderRadius: 8 },
  selectedSourceCopy: { flex: 1, gap: 3 },
  twoColumns: { flexDirection: 'row', gap: 9 },
  availabilityToggle: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
  },
  availabilityText: { color: colors.dark, fontSize: 12, fontWeight: '600' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancelButton: { minHeight: 43, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 10, backgroundColor: colors.paleBlue },
  cancelButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  submitButton: {
    minHeight: 43,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.blue,
  },
  submitButtonText: { color: colors.white, fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.55 },
  errorPanel: { gap: 7, padding: 12, borderRadius: 11, backgroundColor: colors.paleRed },
  errorText: { color: colors.red, fontSize: 12, lineHeight: 17 },
  retryText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  loading: { minHeight: 140, alignItems: 'center', justifyContent: 'center' },
  emptyState: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  productList: { gap: 11, paddingBottom: 14 },
  productCard: {
    flexDirection: 'row',
    gap: 11,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  productPhoto: { width: 82, height: 82, borderRadius: 10, backgroundColor: colors.paleBlue },
  productContent: { flex: 1, gap: 6 },
  productHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 7 },
  productTitleGroup: { flex: 1, gap: 2 },
  productCode: { color: colors.green, fontSize: 10, fontWeight: '800' },
  productName: { color: colors.dark, fontSize: 14, fontWeight: '800' },
  statusBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 10 },
  approvedBadge: { backgroundColor: colors.paleGreen },
  pendingBadge: { backgroundColor: '#FFF4D6' },
  rejectedBadge: { backgroundColor: colors.paleRed },
  statusLabel: { fontSize: 9, fontWeight: '800' },
  approvedLabel: { color: colors.green },
  pendingLabel: { color: '#8C5D00' },
  rejectedLabel: { color: colors.red },
  productMeta: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  rejectionPanel: { padding: 8, borderRadius: 8, backgroundColor: colors.paleRed },
  rejectionText: { color: colors.red, fontSize: 11 },
  actions: { flexDirection: 'row', gap: 7, marginTop: 3 },
  approveButton: {
    minHeight: 36,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: colors.green,
  },
  actionButtonText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  rejectButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 9, backgroundColor: colors.paleRed },
  rejectButtonText: { color: colors.red, fontSize: 11, fontWeight: '800' },
  rejectForm: { gap: 7 },
  multilineInput: { minHeight: 65, paddingTop: 9, textAlignVertical: 'top' },
  availabilityButton: { alignSelf: 'flex-start', minHeight: 34, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8, backgroundColor: colors.paleBlue },
  availabilityButtonText: { color: colors.blue, fontSize: 11, fontWeight: '700' },
});
