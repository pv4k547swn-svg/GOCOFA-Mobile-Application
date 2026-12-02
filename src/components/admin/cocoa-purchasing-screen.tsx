import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { FarmBoundaryMap } from '@/components/admin/farm-boundary-map';
import { CloudinaryImageUploader } from '@/components/cloudinary-image-uploader';
import { getCloudinaryImageUrl, type CloudinaryImage } from '@/lib/cloudinary-api';
import {
  createLocalFarmerRecord,
  createFarmer,
  getFarmerChiefdoms,
  getFarmerProvinces,
  getFarmers,
} from '@/lib/farmer-api';
import type { FarmerChiefdom, FarmerProvince, FarmerRecord } from '@/lib/farmer-api';
import { getFarms } from '@/lib/farm-api';
import type { FarmRecord } from '@/lib/farm-api';
import { captureCurrentLocation } from '@/lib/current-location';
import { generateCocoaReceiptPdf } from '@/lib/cocoa-receipt-pdf';
import { OfflineMutationQueuedError } from '@/lib/offline-client';
import {
  createCocoaPurchase,
  deleteCocoaPurchase,
  getCocoaPurchases,
  updateCocoaPurchase,
  updateCocoaPurchaseVerification,
} from '@/lib/cocoa-purchasing-api';
import type {
  CocoaMobileMoneyProvider,
  CocoaPaymentMethod,
  CocoaPaymentProof,
  CocoaPurchase,
  CocoaPurchaseInput,
} from '@/lib/cocoa-purchasing-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  red: '#B42318',
  green: '#087443',
  paleGreen: '#E8F5EE',
  paleRed: '#FDEDEC',
  paleBlue: '#EEF3FB',
};

type CocoaPurchasingScreenProps = {
  token: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReadFarmers: boolean;
  canCreateFarmer: boolean;
  canReadFarms: boolean;
  isAdmin: boolean;
};

type PurchasePhoto = Pick<CloudinaryImage, 'secureUrl' | 'publicId'>;
type SelectOption = { value: string | number; label: string };
type PurchaseGps = { latitude: number; longitude: number; capturedAt: string };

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

function StatusBadge({ status }: { status: CocoaPurchase['verificationStatus'] }) {
  const label = status === 'verified'
    ? 'Verified'
    : status === 'rejected'
      ? 'Rejected'
      : 'Pending verification';
  const badgeStyle = status === 'verified'
    ? styles.verifiedBadge
    : status === 'rejected'
      ? styles.rejectedBadge
      : styles.pendingBadge;
  const textStyle = status === 'verified'
    ? styles.verifiedText
    : status === 'rejected'
      ? styles.rejectedText
      : styles.pendingText;
  return (
    <View style={[styles.statusBadge, badgeStyle]}>
      <Text style={[styles.statusText, textStyle]}>{label}</Text>
    </View>
  );
}

function SelectField({
  label,
  options,
  value,
  onSelect,
  disabled = false,
  placeholder,
}: {
  label: string;
  options: SelectOption[];
  value: string | number | null;
  onSelect: (value: string | number) => void;
  disabled?: boolean;
  placeholder: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <View style={styles.selectContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: isOpen }}
        disabled={disabled}
        onPress={() => setIsOpen((open) => !open)}
        style={[styles.selectButton, disabled && styles.disabledButton]}>
        <Text style={selected ? styles.selectText : styles.selectPlaceholder}>
          {selected?.label ?? placeholder}
        </Text>
        <MaterialDesignIcons color={colors.muted} name={isOpen ? 'chevron-up' : 'chevron-down'} size={20} />
      </Pressable>
      {isOpen && (
        <ScrollView nestedScrollEnabled style={styles.selectOptions}>
          {options.map((option) => (
            <Pressable
              accessibilityRole="button"
              key={option.value}
              onPress={() => {
                onSelect(option.value);
                setIsOpen(false);
              }}
              style={styles.selectOption}>
              <Text style={styles.selectText}>{option.label}</Text>
            </Pressable>
          ))}
          {options.length === 0 && <Text style={styles.helpText}>No options available.</Text>}
        </ScrollView>
      )}
    </View>
  );
}

export function CocoaPurchasingScreen({
  token,
  canCreate,
  canUpdate,
  canDelete,
  canReadFarmers,
  canCreateFarmer,
  canReadFarms,
  isAdmin,
}: CocoaPurchasingScreenProps) {
  const [purchases, setPurchases] = useState<CocoaPurchase[]>([]);
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [farms, setFarms] = useState<FarmRecord[]>([]);
  const [provinces, setProvinces] = useState<FarmerProvince[]>([]);
  const [chiefdoms, setChiefdoms] = useState<FarmerChiefdom[]>([]);
  const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(null);
  const [farmerSearch, setFarmerSearch] = useState('');
  const [selectedProvinceId, setSelectedProvinceId] = useState<number | null>(null);
  const [selectedChiefdomId, setSelectedChiefdomId] = useState<number | null>(null);
  const [newFarmerName, setNewFarmerName] = useState('');
  const [newFarmerPhone, setNewFarmerPhone] = useState('');
  const [newFarmerDistrict, setNewFarmerDistrict] = useState('');
  const [newFarmerCommunity, setNewFarmerCommunity] = useState('');
  const [newFarmerCooperative, setNewFarmerCooperative] = useState('');
  const [newFarmerPhoto, setNewFarmerPhoto] = useState<PurchasePhoto | null>(null);
  const [isFarmerFormOpen, setIsFarmerFormOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<CocoaPurchase | null>(null);
  const [purchaseToView, setPurchaseToView] = useState<CocoaPurchase | null>(null);
  const [purchaseToDelete, setPurchaseToDelete] = useState<CocoaPurchase | null>(null);
  const [costPerKg, setCostPerKg] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [location, setLocation] = useState<PurchaseGps | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<CocoaPaymentMethod | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<CocoaMobileMoneyProvider | null>(null);
  const [paymentProof, setPaymentProof] = useState<CocoaPaymentProof | null>(null);
  const [photos, setPhotos] = useState<PurchasePhoto[]>([]);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCapturingLocation, setIsCapturingLocation] = useState(false);
  const [isCreatingFarmer, setIsCreatingFarmer] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [chiefdomsLoading, setChiefdomsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isGeneratingReceiptPdf, setIsGeneratingReceiptPdf] = useState(false);
  const [receiptPdfError, setReceiptPdfError] = useState<string | null>(null);

  const loadRecords = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const [nextPurchases, nextFarmers, nextFarms, nextProvinces] = await Promise.all([
        getCocoaPurchases(token),
        canReadFarmers ? getFarmers(token) : Promise.resolve([]),
        canReadFarms ? getFarms(token) : Promise.resolve([]),
        canCreateFarmer ? getFarmerProvinces(token) : Promise.resolve([]),
      ]);
      setPurchases(nextPurchases);
      setFarmers(nextFarmers);
      setFarms(nextFarms);
      setProvinces(nextProvinces);
      const defaultProvince = nextProvinces.find(
        (province) => province.name === 'Eastern Province',
      ) ?? nextProvinces[0];
      if (canCreateFarmer && defaultProvince) setChiefdomsLoading(true);
      setSelectedProvinceId((current) => current ?? defaultProvince?.id ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load cocoa purchases.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [canCreateFarmer, canReadFarmers, canReadFarms, token]);

  useEffect(() => {
    void Promise.resolve().then(() => loadRecords());
  }, [loadRecords]);

  useEffect(() => {
    if (!canCreateFarmer || selectedProvinceId === null) {
      return;
    }
    let active = true;
    void Promise.resolve()
      .then(() => {
        setChiefdomsLoading(true);
        return getFarmerChiefdoms(token, selectedProvinceId);
      })
      .then((nextChiefdoms) => {
        if (active) setChiefdoms(nextChiefdoms);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setFormError(loadError instanceof Error ? loadError.message : 'Unable to load chiefdoms.');
        }
      })
      .finally(() => {
        if (active) setChiefdomsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canCreateFarmer, selectedProvinceId, token]);

  const filteredFarmers = useMemo(() => {
    const query = farmerSearch.trim().toLowerCase();
    return (query
      ? farmers.filter((farmer) =>
          `${farmer.fullName} ${farmer.phoneNumber}`.toLowerCase().includes(query),
        )
      : farmers
    ).slice(0, 8);
  }, [farmers, farmerSearch]);

  const selectedFarmer = farmers.find((farmer) => farmer.id === selectedFarmerId) ?? null;
  const availableFarms = farms.filter((farm) => farm.farmerId === selectedFarmerId);
  const totalPreview = Number(costPerKg) * Number(quantityKg);

  const openNewPurchase = () => {
    setEditingPurchase(null);
    setSelectedFarmerId(null);
    setSelectedFarmId(null);
    setFarmerSearch('');
    setCostPerKg('');
    setQuantityKg('');
    setLocation(null);
    setPaymentMethod(null);
    setPaymentProvider(null);
    setPaymentProof(null);
    setPhotos([]);
    setIsFarmerFormOpen(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditPurchase = (purchase: CocoaPurchase) => {
    setEditingPurchase(purchase);
    setSelectedFarmerId(purchase.farmerId);
    setSelectedFarmId(purchase.farmId);
    setFarmerSearch('');
    setCostPerKg(String(purchase.costPerKg));
    setQuantityKg(String(purchase.quantityKg));
    setLocation(null);
    setPaymentMethod(purchase.paymentMethod);
    setPaymentProvider(purchase.paymentProvider);
    setPaymentProof(purchase.paymentProof);
    setPhotos(purchase.photos.map(({ secureUrl, publicId }) => ({ secureUrl, publicId })));
    setIsFarmerFormOpen(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const captureLocation = async () => {
    setIsCapturingLocation(true);
    setFormError(null);
    try {
      setLocation(await captureCurrentLocation());
    } catch (captureError) {
      setFormError(captureError instanceof Error
        ? captureError.message
        : 'Unable to capture the current GPS location.');
    } finally {
      setIsCapturingLocation(false);
    }
  };

  const registerFarmer = async () => {
    if (!selectedProvinceId || !selectedChiefdomId || !newFarmerDistrict.trim() || !newFarmerPhoto) {
      setFormError('Complete the farmer location details and upload a profile photo.');
      return;
    }
    setIsCreatingFarmer(true);
    setFormError(null);
    const input = {
      fullName: newFarmerName,
      phoneNumber: newFarmerPhone,
      provinceId: selectedProvinceId,
      chiefdomId: selectedChiefdomId,
      district: newFarmerDistrict,
      community: newFarmerCommunity,
      cooperativeName: newFarmerCooperative,
      profilePhotoUrl: newFarmerPhoto.secureUrl,
      profilePhotoPublicId: newFarmerPhoto.publicId,
    };
    try {
      const farmer = await createFarmer(token, input);
      setFarmers((current) => [farmer, ...current.filter((item) => item.id !== farmer.id)]);
      setSelectedFarmerId(farmer.id);
      setSelectedFarmId(null);
      setFarmerSearch('');
      setNewFarmerName('');
      setNewFarmerPhone('');
      setNewFarmerDistrict('');
      setNewFarmerCommunity('');
      setNewFarmerCooperative('');
      setNewFarmerPhoto(null);
      setIsFarmerFormOpen(false);
    } catch (createError) {
      if (createError instanceof OfflineMutationQueuedError) {
        const provinceName = provinces.find((province) => province.id === selectedProvinceId)?.name ?? '';
        const chiefdomName = chiefdoms.find((chiefdom) => chiefdom.id === selectedChiefdomId)?.name ?? '';
        const farmer = createLocalFarmerRecord(
          createError.localRecordId,
          input,
          provinceName,
          chiefdomName,
        );
        setFarmers((current) => [farmer, ...current.filter((item) => item.id !== farmer.id)]);
        setSelectedFarmerId(farmer.id);
        setSelectedFarmId(null);
        setFarmerSearch('');
        setNewFarmerName('');
        setNewFarmerPhone('');
        setNewFarmerDistrict('');
        setNewFarmerCommunity('');
        setNewFarmerCooperative('');
        setNewFarmerPhoto(null);
        setIsFarmerFormOpen(false);
        setFormError(null);
        return;
      }
      setFormError(createError instanceof Error ? createError.message : 'Unable to register farmer.');
    } finally {
      setIsCreatingFarmer(false);
    }
  };

  const submitPurchase = async () => {
    if (isFarmerFormOpen) {
      setFormError('Finish registering the farmer before saving the purchase.');
      return;
    }
    if (!selectedFarmerId) {
      setFormError('Select an existing farmer or register a new farmer.');
      return;
    }
    if (!paymentMethod) {
      setFormError('Select a payment type.');
      return;
    }
    if (paymentMethod === 'mobile_money' && !paymentProvider) {
      setFormError('Select Africell Money or Orange Money.');
      return;
    }
    if (paymentMethod !== 'cash' && !paymentProof) {
      setFormError('Upload proof of payment for Mobile Money or Bank.');
      return;
    }
    if (photos.length === 0) {
      setFormError('Upload at least one photo of the cocoa purchase.');
      return;
    }

    const input: CocoaPurchaseInput = {
      farmerId: selectedFarmerId,
      farmId: selectedFarmId,
      costPerKg,
      quantityKg,
      paymentMethod,
      paymentProvider,
      paymentProof,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      locationCapturedAt: location?.capturedAt ?? null,
      photos,
    };
    setIsSubmitting(true);
    setFormError(null);
    try {
      const purchase = editingPurchase
        ? await updateCocoaPurchase(token, editingPurchase.id, input)
        : await createCocoaPurchase(token, input);
      setPurchases((current) => editingPurchase
        ? current.map((item) => item.id === purchase.id ? purchase : item)
        : [purchase, ...current]);
      setEditingPurchase(null);
      setIsFormOpen(false);
    } catch (saveError) {
      if (saveError instanceof OfflineMutationQueuedError) {
        setFormError(null);
        setEditingPurchase(null);
        setIsFormOpen(false);
        return;
      }
      setFormError(saveError instanceof Error ? saveError.message : 'Unable to save cocoa purchase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const reviewPurchase = async (status: 'verified' | 'rejected') => {
    if (!purchaseToView) return;
    if (status === 'rejected' && !rejectionReason.trim()) {
      setFormError('Enter a reason for rejecting this purchase.');
      return;
    }
    setIsReviewing(true);
    setFormError(null);
    try {
      const purchase = await updateCocoaPurchaseVerification(
        token,
        purchaseToView.id,
        status,
        status === 'rejected' ? rejectionReason : undefined,
      );
      setPurchases((current) => current.map((item) => item.id === purchase.id ? purchase : item));
      setPurchaseToView(purchase);
      setShowRejectForm(false);
      setRejectionReason('');
    } catch (reviewError) {
      setFormError(reviewError instanceof Error ? reviewError.message : 'Unable to review purchase.');
    } finally {
      setIsReviewing(false);
    }
  };

  const savePurchaseReceiptPdf = async (purchase: CocoaPurchase) => {
    if (!purchase.receiptNumber || purchase.verificationStatus !== 'verified') return;
    setIsGeneratingReceiptPdf(true);
    setReceiptPdfError(null);
    try {
      await generateCocoaReceiptPdf({
        receiptNumber: purchase.receiptNumber,
        transactionId: purchase.transactionId,
        farmerName: purchase.farmerName,
        farmCode: purchase.farmCode,
        quantityKg: purchase.quantityKg,
        costPerKg: purchase.costPerKg,
        totalCost: purchase.totalCost,
        paymentMethod: purchase.paymentMethod,
        paymentProvider: purchase.paymentProvider,
        latitude: purchase.latitude,
        longitude: purchase.longitude,
        verifiedAt: purchase.reviewedAt ?? purchase.updatedAt,
        createdAt: purchase.createdAt,
      });
    } catch (pdfError) {
      setReceiptPdfError(
        pdfError instanceof Error ? pdfError.message : 'Unable to generate the receipt PDF.',
      );
    } finally {
      setIsGeneratingReceiptPdf(false);
    }
  };

  const removePurchase = async () => {
    if (!purchaseToDelete) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteCocoaPurchase(token, purchaseToDelete.id);
      setPurchases((current) => current.filter((purchase) => purchase.id !== purchaseToDelete.id));
      setPurchaseToDelete(null);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete purchase.');
    } finally {
      setIsDeleting(false);
    }
  };

  const closeForm = () => {
    if (isSubmitting || isCreatingFarmer) return;
    setIsFormOpen(false);
    setFormError(null);
  };

  return (
    <View style={styles.container}>
      <View style={styles.listHeader}>
        <View style={styles.headerCopy}>
          <Text style={styles.sectionTitle}>Cocoa purchases</Text>
          <Text style={styles.helpText}>Record cocoa purchases for admin verification.</Text>
        </View>
        {canCreate && (
          <Pressable
            accessibilityRole="button"
            onPress={openNewPurchase}
            style={styles.addButton}>
            <MaterialDesignIcons color={colors.white} name="plus" size={19} />
            <Text style={styles.addButtonText}>Add purchase</Text>
          </Pressable>
        )}
      </View>

      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorPanel}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void loadRecords(true)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}
      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
      ) : purchases.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialDesignIcons color={colors.muted} name="basket-outline" size={32} />
          <Text style={styles.emptyTitle}>No cocoa purchases yet</Text>
          <Text style={styles.helpText}>New transactions will appear here for review.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.purchaseList}
          refreshControl={
            <RefreshControl
              onRefresh={() => void loadRecords(true)}
              refreshing={isRefreshing}
              tintColor={colors.blue}
            />
          }>
          {purchases.map((purchase) => (
            <View key={purchase.id} style={styles.purchaseCard}>
              {purchase.photos[0] && (
                <Image source={{ uri: purchase.photos[0].secureUrl }} style={styles.purchasePhoto} />
              )}
              <View style={styles.cardContent}>
                <View style={styles.cardTitleRow}>
                  <Text style={styles.transactionId}>{purchase.transactionId}</Text>
                  <StatusBadge status={purchase.verificationStatus} />
                </View>
                <Text style={styles.farmerName}>{purchase.farmerName}</Text>
                <Text style={styles.cardMeta}>
                  {purchase.farmCode ?? 'No farm linked'} · {purchase.quantityKg.toLocaleString()} kg
                </Text>
                <Text style={styles.cardAmount}>{formatAmount(purchase.totalCost)}</Text>
                <Text style={styles.timestamp}>Recorded {formatTimestamp(purchase.createdAt)}</Text>
                {purchase.verificationStatus === 'rejected' && purchase.rejectionReason && (
                  <Text style={styles.rejectionReason}>Reason: {purchase.rejectionReason}</Text>
                )}
                <View style={styles.cardActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setPurchaseToView(purchase);
                      setFormError(null);
                      setReceiptPdfError(null);
                      setShowRejectForm(false);
                    }}
                    style={styles.detailsButton}>
                    <Text style={styles.detailsButtonText}>View record</Text>
                    <MaterialDesignIcons color={colors.blue} name="chevron-right" size={18} />
                  </Pressable>
                  {canUpdate && purchase.verificationStatus !== 'verified' && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${purchase.transactionId}`}
                      onPress={() => openEditPurchase(purchase)}
                      style={styles.iconButton}>
                      <MaterialDesignIcons color={colors.blue} name="pencil-outline" size={19} />
                    </Pressable>
                  )}
                  {canDelete && purchase.verificationStatus !== 'verified' && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${purchase.transactionId}`}
                      onPress={() => setPurchaseToDelete(purchase)}
                      style={styles.iconButton}>
                      <MaterialDesignIcons color={colors.red} name="delete-outline" size={19} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      <Modal animationType="slide" onRequestClose={closeForm} visible={isFormOpen}>
        <SafeAreaProvider style={styles.modalScreen}>
          <SafeAreaView edges={['top', 'bottom']} style={styles.modalScreen}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingPurchase ? 'Edit cocoa purchase' : 'Record cocoa purchase'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close cocoa purchase form"
                disabled={isSubmitting || isCreatingFarmer}
                hitSlop={8}
                onPress={closeForm}
                style={styles.closeButton}>
                <MaterialDesignIcons color={colors.dark} name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Farmer</Text>
              {selectedFarmer && (
                <View style={styles.selectedFarmer}>
                  <View style={styles.selectedFarmerCopy}>
                    <Text style={styles.farmerName}>{selectedFarmer.fullName}</Text>
                    <Text style={styles.cardMeta}>{selectedFarmer.phoneNumber}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear selected farmer"
                    onPress={() => {
                      setSelectedFarmerId(null);
                      setSelectedFarmId(null);
                    }}
                    style={styles.iconButton}>
                    <MaterialDesignIcons color={colors.dark} name="close" size={18} />
                  </Pressable>
                </View>
              )}
              {canReadFarmers && (
                <>
                  <TextInput
                    accessibilityLabel="Search farmers"
                    autoCapitalize="words"
                    onChangeText={setFarmerSearch}
                    placeholder="Search farmer name or phone"
                    style={styles.input}
                    value={farmerSearch}
                  />
                  {!selectedFarmer && filteredFarmers.map((farmer) => (
                    <Pressable
                      accessibilityRole="button"
                      key={farmer.id}
                      onPress={() => {
                        setSelectedFarmerId(farmer.id);
                        setSelectedFarmId(null);
                      }}
                      style={styles.farmerOption}>
                      <Text style={styles.farmerName}>{farmer.fullName}</Text>
                      <Text style={styles.cardMeta}>{farmer.phoneNumber}</Text>
                    </Pressable>
                  ))}
                  {farmers.length === 0 && (
                    <Text style={styles.helpText}>No farmer records are available yet.</Text>
                  )}
                </>
              )}
              {canCreateFarmer && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setIsFarmerFormOpen((open) => !open);
                    setFormError(null);
                  }}
                  style={styles.secondaryButton}>
                  <MaterialDesignIcons color={colors.blue} name="account-plus-outline" size={18} />
                  <Text style={styles.secondaryButtonText}>
                    {isFarmerFormOpen ? 'Cancel new farmer' : 'Register a new farmer'}
                  </Text>
                </Pressable>
              )}
              {!canReadFarmers && !canCreateFarmer && (
                <Text style={styles.helpText}>
                  Farmer selection requires Farmer Management read access, or create access to register a farmer.
                </Text>
              )}

              {isFarmerFormOpen && canCreateFarmer && (
                <View style={styles.inlineForm}>
                  <Text style={styles.subheading}>New farmer details</Text>
                  <TextInput
                    autoCapitalize="words"
                    maxLength={120}
                    onChangeText={setNewFarmerName}
                    placeholder="Farmer full name"
                    style={styles.input}
                    value={newFarmerName}
                  />
                  <TextInput
                    keyboardType="phone-pad"
                    maxLength={12}
                    onChangeText={setNewFarmerPhone}
                    placeholder="+23276123456"
                    style={styles.input}
                    value={newFarmerPhone}
                  />
                  <SelectField
                    label="Province"
                    onSelect={(value) => {
                      if (typeof value !== 'number') return;
                      setSelectedProvinceId(value);
                      setSelectedChiefdomId(null);
                      setChiefdoms([]);
                      setChiefdomsLoading(true);
                    }}
                    options={provinces.map((province) => ({
                      value: province.id,
                      label: province.name,
                    }))}
                    placeholder="Select province"
                    value={selectedProvinceId}
                  />
                  <SelectField
                    disabled={selectedProvinceId === null || chiefdomsLoading}
                    label="Chiefdom"
                    onSelect={(value) => {
                      if (typeof value === 'number') setSelectedChiefdomId(value);
                    }}
                    options={chiefdoms.map((chiefdom) => ({
                      value: chiefdom.id,
                      label: chiefdom.name,
                    }))}
                    placeholder={chiefdomsLoading ? 'Loading chiefdoms…' : 'Select chiefdom'}
                    value={selectedChiefdomId}
                  />
                  <TextInput
                    autoCapitalize="words"
                    maxLength={100}
                    onChangeText={setNewFarmerDistrict}
                    placeholder="District"
                    style={styles.input}
                    value={newFarmerDistrict}
                  />
                  <TextInput
                    autoCapitalize="words"
                    maxLength={160}
                    onChangeText={setNewFarmerCommunity}
                    placeholder="Community"
                    style={styles.input}
                    value={newFarmerCommunity}
                  />
                  <TextInput
                    autoCapitalize="words"
                    maxLength={160}
                    onChangeText={setNewFarmerCooperative}
                    placeholder="Cooperative"
                    style={styles.input}
                    value={newFarmerCooperative}
                  />
                  <CloudinaryImageUploader
                    label="Upload farmer profile photo"
                    onUploaded={setNewFarmerPhoto}
                    scope="farmer"
                    token={token}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={isCreatingFarmer}
                    onPress={() => void registerFarmer()}
                    style={[styles.primaryButton, isCreatingFarmer && styles.disabledButton]}>
                    {isCreatingFarmer
                      ? <ActivityIndicator color={colors.white} />
                      : <Text style={styles.primaryButtonText}>Save and select farmer</Text>}
                  </Pressable>
                </View>
              )}

              <SelectField
                disabled={!selectedFarmerId || !canReadFarms}
                label="Farm"
                onSelect={(value) => {
                  if (typeof value === 'string') setSelectedFarmId(value);
                }}
                options={availableFarms.map((farm) => ({
                  value: farm.id,
                  label: `${farm.farmCode} · ${farm.areaHectares.toFixed(2)} ha`,
                }))}
                placeholder={
                  !canReadFarms
                    ? 'Farm read permission required'
                    : !selectedFarmerId
                      ? 'Select a farmer first'
                      : 'No farm linked or select a farm'
                }
                value={selectedFarmId}
              />
              {!canReadFarms && (
                <Text style={styles.helpText}>
                  Farm details are hidden until Farm and GPS Mapping read access is assigned.
                </Text>
              )}

              <View style={styles.sectionDivider} />
              <Text style={styles.fieldLabel}>Purchase details</Text>
              <TextInput
                keyboardType="decimal-pad"
                maxLength={13}
                onChangeText={setCostPerKg}
                placeholder="Cost per kg (Le)"
                style={styles.input}
                value={costPerKg}
              />
              <TextInput
                keyboardType="decimal-pad"
                maxLength={15}
                onChangeText={setQuantityKg}
                placeholder="Quantity (kg)"
                style={styles.input}
                value={quantityKg}
              />
              <View style={styles.totalPanel}>
                <Text style={styles.totalLabel}>Calculated total</Text>
                <Text style={styles.totalValue}>
                  {Number.isFinite(totalPreview) && totalPreview > 0
                    ? formatAmount(totalPreview)
                    : 'Le 0.00'}
                </Text>
                <Text style={styles.helpText}>The server calculates and stores the final amount.</Text>
              </View>

              <View style={styles.sectionDivider} />
              <SelectField
                label="How was the farmer paid?"
                onSelect={(value) => {
                  if (value !== 'cash' && value !== 'mobile_money' && value !== 'bank') return;
                  if (value !== paymentMethod) {
                    setPaymentProof(null);
                    setPaymentProvider(null);
                  }
                  setPaymentMethod(value);
                }}
                options={[
                  { value: 'cash', label: 'Cash' },
                  { value: 'mobile_money', label: 'Mobile Money' },
                  { value: 'bank', label: 'Bank' },
                ]}
                placeholder="Select payment type"
                value={paymentMethod}
              />
              {paymentMethod === 'mobile_money' && (
                <SelectField
                  label="Mobile Money provider"
                  onSelect={(value) => {
                    if (value !== 'africell' && value !== 'orange') return;
                    if (value !== paymentProvider) setPaymentProof(null);
                    setPaymentProvider(value);
                  }}
                  options={[
                    { value: 'africell', label: 'Africell Money' },
                    { value: 'orange', label: 'Orange Money' },
                  ]}
                  placeholder="Select provider"
                  value={paymentProvider}
                />
              )}
              {paymentMethod && paymentMethod !== 'cash' && (
                <>
                  <Text style={styles.helpText}>
                    Upload a payment proof photo or screenshot. This is required for Mobile Money and Bank.
                  </Text>
                  <CloudinaryImageUploader
                    imageUrl={paymentProof?.secureUrl ? getCloudinaryImageUrl(paymentProof.secureUrl, 512) : undefined}
                    label={paymentProof ? 'Replace payment proof' : 'Upload payment proof'}
                    onUploaded={(image) => setPaymentProof({
                      secureUrl: image.secureUrl,
                      publicId: image.publicId,
                    })}
                    scope="purchase"
                    token={token}
                  />
                </>
              )}

              <View style={styles.sectionDivider} />
              <Text style={styles.fieldLabel}>Purchase location</Text>
              <Text style={styles.helpText}>
                GPS capture is optional. If captured, the location must be fresh within 10 minutes.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={isCapturingLocation}
                onPress={() => void captureLocation()}
                style={[styles.secondaryButton, isCapturingLocation && styles.disabledButton]}>
                {isCapturingLocation
                  ? <ActivityIndicator color={colors.blue} />
                  : <MaterialDesignIcons color={colors.blue} name="crosshairs-gps" size={18} />}
                <Text style={styles.secondaryButtonText}>
                  {isCapturingLocation ? 'Capturing GPS…' : location ? 'Capture again' : 'Capture current GPS'}
                </Text>
              </Pressable>
              {location && (
                <View style={styles.locationPanel}>
                  <Text style={styles.locationText}>
                    {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                  </Text>
                  <Text style={styles.timestamp}>Captured {formatTimestamp(location.capturedAt)}</Text>
                </View>
              )}
              {!location && (
                <Text style={styles.helpText}>
                  {editingPurchase && editingPurchase.latitude !== null
                    ? 'No new GPS captured. The existing location will be kept.'
                    : 'You can submit this purchase without GPS.'}
                </Text>
              )}
              {location && (
                <View style={styles.locationMap}>
                  <FarmBoundaryMap
                    center={location}
                    editable={false}
                    onAddPoint={() => null}
                    points={[location]}
                  />
                </View>
              )}

              <View style={styles.sectionDivider} />
              <Text style={styles.fieldLabel}>Cocoa purchase photos</Text>
              <Text style={styles.helpText}>Upload 1–5 photos of the cocoa being purchased.</Text>
              {photos.map((photo) => (
                <View key={photo.publicId} style={styles.photoRow}>
                  <Image source={{ uri: photo.secureUrl }} style={styles.photoThumbnail} />
                  <Text numberOfLines={1} style={styles.photoName}>{photo.publicId}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove cocoa purchase photo"
                    onPress={() => setPhotos((current) =>
                      current.filter((item) => item.publicId !== photo.publicId))}
                    style={styles.iconButton}>
                    <MaterialDesignIcons color={colors.red} name="close" size={19} />
                  </Pressable>
                </View>
              ))}
              {photos.length < 5 && (
                <CloudinaryImageUploader
                  key={`${editingPurchase?.id ?? 'new'}-${photos.length}`}
                  label="Upload purchase photo"
                  onUploaded={(image) => setPhotos((current) => [
                    ...current,
                    { secureUrl: image.secureUrl, publicId: image.publicId },
                  ])}
                  scope="purchase"
                  token={token}
                />
              )}
              {formError && (
                <Text accessibilityLiveRegion="polite" style={styles.errorText}>{formError}</Text>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => void submitPurchase()}
                style={[styles.primaryButton, isSubmitting && styles.disabledButton]}>
                {isSubmitting
                  ? <ActivityIndicator color={colors.white} />
                  : <Text style={styles.primaryButtonText}>
                      {editingPurchase ? 'Save changes and resubmit' : 'Submit for admin verification'}
                    </Text>}
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => {
          setPurchaseToView(null);
          setFormError(null);
        }}
        visible={purchaseToView !== null}>
        {purchaseToView && (
          <SafeAreaProvider style={styles.modalScreen}>
            <SafeAreaView edges={['top', 'bottom']} style={styles.modalScreen}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Purchase record</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close purchase record"
                  hitSlop={8}
                  onPress={() => {
                    setPurchaseToView(null);
                    setFormError(null);
                    setReceiptPdfError(null);
                  }}
                  style={styles.closeButton}>
                  <MaterialDesignIcons color={colors.dark} name="close" size={22} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={styles.modalContent}>
                <View style={styles.cardTitleRow}>
                  <Text style={styles.transactionId}>{purchaseToView.transactionId}</Text>
                  <StatusBadge status={purchaseToView.verificationStatus} />
                </View>
                <Text style={styles.detailName}>{purchaseToView.farmerName}</Text>
                <Text style={styles.cardMeta}>{purchaseToView.farmCode ?? 'No farm linked'}</Text>
                <Text style={styles.detailMeta}>
                  {purchaseToView.quantityKg.toLocaleString()} kg at {formatAmount(purchaseToView.costPerKg)} / kg
                </Text>
                <Text style={styles.totalValue}>{formatAmount(purchaseToView.totalCost)}</Text>
                <Text style={styles.detailMeta}>
                  Payment: {formatPaymentMethod(
                    purchaseToView.paymentMethod,
                    purchaseToView.paymentProvider,
                  )}
                </Text>
                {purchaseToView.latitude !== null && purchaseToView.longitude !== null ? (
                  <Text style={styles.detailMeta}>
                    GPS {purchaseToView.latitude.toFixed(6)}, {purchaseToView.longitude.toFixed(6)}
                  </Text>
                ) : (
                  <Text style={styles.detailMeta}>GPS not captured</Text>
                )}
                {purchaseToView.locationCapturedAt && (
                  <Text style={styles.timestamp}>
                    Location captured {formatTimestamp(purchaseToView.locationCapturedAt)}
                  </Text>
                )}
                <Text style={styles.timestamp}>Created {formatTimestamp(purchaseToView.createdAt)}</Text>
                <Text style={styles.timestamp}>Last updated {formatTimestamp(purchaseToView.updatedAt)}</Text>
                {purchaseToView.reviewedAt && (
                  <Text style={styles.timestamp}>
                    Reviewed {formatTimestamp(purchaseToView.reviewedAt)}
                  </Text>
                )}
                {purchaseToView.receiptNumber ? (
                  <View style={styles.receiptPanel}>
                    <Text style={styles.receiptLabel}>Verified receipt</Text>
                    <Text style={styles.receiptNumber}>{purchaseToView.receiptNumber}</Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isGeneratingReceiptPdf}
                      onPress={() => void savePurchaseReceiptPdf(purchaseToView)}
                      style={[styles.receiptPdfButton, isGeneratingReceiptPdf && styles.disabledButton]}>
                      {isGeneratingReceiptPdf
                        ? <ActivityIndicator color={colors.blue} size="small" />
                        : <MaterialDesignIcons color={colors.blue} name="file-pdf-box" size={19} />}
                      <Text style={styles.receiptPdfButtonText}>
                        {isGeneratingReceiptPdf ? 'Preparing PDF…' : 'Save receipt as PDF'}
                      </Text>
                    </Pressable>
                    {receiptPdfError && (
                      <Text accessibilityLiveRegion="polite" style={styles.errorText}>
                        {receiptPdfError}
                      </Text>
                    )}
                  </View>
                ) : (
                  <Text style={styles.timestamp}>
                    Receipt will be generated after admin verification.
                  </Text>
                )}
                {purchaseToView.paymentProof && (
                  <View style={styles.detailPhotos}>
                    <Text style={styles.fieldLabel}>Payment proof</Text>
                    <Image
                      accessibilityLabel="Payment proof"
                      source={{ uri: purchaseToView.paymentProof.secureUrl }}
                      style={styles.detailPhoto}
                    />
                  </View>
                )}
                <View style={styles.detailPhotos}>
                  {purchaseToView.photos.map((photo) => (
                    <Image
                      key={photo.publicId}
                      source={{ uri: photo.secureUrl }}
                      style={styles.detailPhoto}
                    />
                  ))}
                </View>
                {purchaseToView.verificationStatus === 'rejected' && purchaseToView.rejectionReason && (
                  <View style={styles.reasonPanel}>
                    <Text style={styles.reasonTitle}>Rejection reason</Text>
                    <Text style={styles.reasonText}>{purchaseToView.rejectionReason}</Text>
                  </View>
                )}
                {isAdmin && purchaseToView.verificationStatus === 'pending' && (
                  <View style={styles.cardActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isReviewing}
                      onPress={() => void reviewPurchase('verified')}
                      style={styles.verifyButton}>
                      {isReviewing
                        ? <ActivityIndicator color={colors.white} />
                        : <Text style={styles.primaryButtonText}>Verify and add to inventory</Text>}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isReviewing}
                      onPress={() => setShowRejectForm((shown) => !shown)}
                      style={styles.rejectButton}>
                      <Text style={styles.rejectButtonText}>Reject</Text>
                    </Pressable>
                  </View>
                )}
                {showRejectForm && isAdmin && (
                  <View style={styles.inlineForm}>
                    <Text style={styles.fieldLabel}>Reason for rejection</Text>
                    <TextInput
                      maxLength={1000}
                      multiline
                      onChangeText={setRejectionReason}
                      placeholder="Explain what needs to be corrected"
                      style={[styles.input, styles.multilineInput]}
                      value={rejectionReason}
                    />
                    <Pressable
                      accessibilityRole="button"
                      disabled={isReviewing}
                      onPress={() => void reviewPurchase('rejected')}
                      style={styles.rejectButton}>
                      <Text style={styles.rejectButtonText}>
                        {isReviewing ? 'Submitting…' : 'Submit rejection'}
                      </Text>
                    </Pressable>
                  </View>
                )}
                {formError && (
                  <Text accessibilityLiveRegion="polite" style={styles.errorText}>{formError}</Text>
                )}
              </ScrollView>
            </SafeAreaView>
          </SafeAreaProvider>
        )}
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setPurchaseToDelete(null)}
        transparent
        visible={purchaseToDelete !== null}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.modalTitle}>Delete purchase?</Text>
            <Text style={styles.helpText}>
              This permanently deletes {purchaseToDelete?.transactionId}. Verified inventory receipts cannot be deleted.
            </Text>
            {error && <Text style={styles.errorText}>{error}</Text>}
            <View style={styles.cardActions}>
              <Pressable
                accessibilityRole="button"
                disabled={isDeleting}
                onPress={() => setPurchaseToDelete(null)}
                style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isDeleting}
                onPress={() => void removePurchase()}
                style={styles.rejectButton}>
                <Text style={styles.rejectButtonText}>{isDeleting ? 'Deleting…' : 'Delete purchase'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  listHeader: {
    alignItems: 'center',
    gap: 12,
  },
  headerCopy: { alignItems: 'center', gap: 2 },
  sectionTitle: { color: colors.dark, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  helpText: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  addButton: {
    alignSelf: 'center',
    minWidth: 150,
    minHeight: 46,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: colors.blue,
  },
  addButtonText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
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
  errorPanel: { gap: 6, padding: 13, borderRadius: 12, backgroundColor: colors.paleRed },
  errorText: { color: colors.red, fontSize: 13, lineHeight: 19 },
  retryText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  purchaseList: { gap: 12, paddingBottom: 14 },
  purchaseCard: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  purchasePhoto: { width: '100%', height: 170, backgroundColor: colors.background },
  cardContent: { gap: 8, padding: 14 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  transactionId: { color: colors.blue, fontSize: 16, fontWeight: '800' },
  farmerName: { color: colors.dark, fontSize: 15, fontWeight: '700' },
  cardMeta: { color: colors.muted, fontSize: 13 },
  cardAmount: { color: colors.dark, fontSize: 16, fontWeight: '800' },
  timestamp: { color: colors.muted, fontSize: 11 },
  rejectionReason: { color: colors.red, fontSize: 13, lineHeight: 19 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 },
  statusText: { fontSize: 11, fontWeight: '800' },
  pendingBadge: { backgroundColor: '#FFF5D6' },
  pendingText: { color: '#8C5D00' },
  verifiedBadge: { backgroundColor: colors.paleGreen },
  verifiedText: { color: colors.green },
  rejectedBadge: { backgroundColor: colors.paleRed },
  rejectedText: { color: colors.red },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  detailsButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
  },
  detailsButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  modalScreen: { flex: 1, backgroundColor: colors.white },
  modalHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { color: colors.dark, fontSize: 19, fontWeight: '800' },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalContent: { gap: 14, padding: 18, paddingBottom: 36 },
  fieldLabel: { color: colors.dark, fontSize: 14, fontWeight: '700' },
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 14,
  },
  selectedFarmer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.paleBlue,
  },
  selectedFarmerCopy: { flex: 1, gap: 3 },
  farmerOption: {
    gap: 3,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  secondaryButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  secondaryButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  inlineForm: {
    gap: 11,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.background,
  },
  subheading: { color: colors.dark, fontSize: 15, fontWeight: '800' },
  selectContainer: { gap: 6 },
  selectButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  selectText: { color: colors.dark, fontSize: 14 },
  selectPlaceholder: { color: colors.muted, fontSize: 14 },
  selectOptions: {
    maxHeight: 190,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  selectOption: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 12 },
  disabledButton: { opacity: 0.55 },
  sectionDivider: { height: 1, marginVertical: 3, backgroundColor: colors.border },
  totalPanel: { gap: 4, padding: 13, borderRadius: 12, backgroundColor: colors.paleBlue },
  totalLabel: { color: colors.muted, fontSize: 12 },
  totalValue: { color: colors.blue, fontSize: 20, fontWeight: '800' },
  locationPanel: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: colors.paleGreen },
  locationMap: { width: '100%', overflow: 'hidden', borderRadius: 14 },
  locationText: { color: colors.green, fontSize: 14, fontWeight: '700' },
  receiptPanel: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: colors.paleGreen },
  receiptLabel: { color: colors.green, fontSize: 12, fontWeight: '700' },
  receiptNumber: { color: colors.green, fontSize: 17, fontWeight: '800' },
  receiptPdfButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  receiptPdfButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
  },
  photoThumbnail: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.background },
  photoName: { flex: 1, color: colors.dark, fontSize: 12 },
  primaryButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  detailName: { color: colors.dark, fontSize: 19, fontWeight: '800' },
  detailMeta: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  detailPhotos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  detailPhoto: { width: 135, height: 135, borderRadius: 12, backgroundColor: colors.background },
  reasonPanel: { gap: 5, padding: 13, borderRadius: 12, backgroundColor: colors.paleRed },
  reasonTitle: { color: colors.red, fontSize: 13, fontWeight: '800' },
  reasonText: { color: colors.red, fontSize: 13, lineHeight: 19 },
  verifyButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    borderRadius: 11,
    backgroundColor: colors.green,
  },
  rejectButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 11,
    backgroundColor: colors.red,
  },
  rejectButtonText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  multilineInput: { minHeight: 90, textAlignVertical: 'top', paddingTop: 10 },
  confirmBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(23, 36, 58, 0.48)',
  },
  confirmCard: { width: '100%', gap: 13, padding: 18, borderRadius: 16, backgroundColor: colors.white },
});
