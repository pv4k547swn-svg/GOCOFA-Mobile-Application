import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { CloudinaryImageUploader } from '@/components/cloudinary-image-uploader';
import { getCloudinaryImageUrl, type CloudinaryImage } from '@/lib/cloudinary-api';
import {
  createFarmer,
  deleteFarmer as deleteFarmerRecord,
  getFarmerChiefdoms,
  getFarmerProvinces,
  getFarmers,
  updateFarmer,
  updateFarmerVerification,
} from '@/lib/farmer-api';
import type { FarmerChiefdom, FarmerProvince, FarmerRecord } from '@/lib/farmer-api';
import { OfflineMutationQueuedError } from '@/lib/offline-client';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  red: '#B42318',
  green: '#087443',
};

type FarmerManagementScreenProps = {
  token: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  isAdmin: boolean;
};

type Option = {
  value: number;
  label: string;
};

export function FarmerManagementScreen({
  token,
  canCreate,
  canUpdate,
  canDelete,
  isAdmin,
}: FarmerManagementScreenProps) {
  const [provinces, setProvinces] = useState<FarmerProvince[]>([]);
  const [chiefdomData, setChiefdomData] = useState<{
    provinceId: number;
    chiefdoms: FarmerChiefdom[];
  } | null>(null);
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [provinceId, setProvinceId] = useState<number | null>(null);
  const [chiefdomId, setChiefdomId] = useState<number | null>(null);
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [district, setDistrict] = useState('');
  const [community, setCommunity] = useState('');
  const [cooperativeName, setCooperativeName] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<
    Pick<CloudinaryImage, 'secureUrl' | 'publicId'> | null
  >(null);
  const [reviewing, setReviewing] = useState(false);
  const [submittedFarmer, setSubmittedFarmer] = useState<FarmerRecord | null>(null);
  const [queuedFarmerName, setQueuedFarmerName] = useState<string | null>(null);
  const [queuedFarmerNeedsReview, setQueuedFarmerNeedsReview] = useState(false);
  const [editingFarmer, setEditingFarmer] = useState<FarmerRecord | null>(null);
  const [isRegistrationModalOpen, setIsRegistrationModalOpen] = useState(false);
  const [farmerToView, setFarmerToView] = useState<FarmerRecord | null>(null);
  const [farmerToReject, setFarmerToReject] = useState<FarmerRecord | null>(null);
  const [farmerToDelete, setFarmerToDelete] = useState<FarmerRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [isDeletingFarmer, setIsDeletingFarmer] = useState(false);
  const [verifyingFarmerId, setVerifyingFarmerId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingChiefdomProvinceId, setLoadingChiefdomProvinceId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getFarmerProvinces(token), getFarmers(token)])
      .then(([nextProvinces, nextFarmers]) => {
        if (!active) return;
        setProvinces(nextProvinces);
        setFarmers(nextFarmers);
        const defaultProvince = nextProvinces.find(
          (province) => province.name === 'Eastern Province',
        ) ?? nextProvinces[0];
        setLoadingChiefdomProvinceId(defaultProvince?.id ?? null);
        setProvinceId((current) => current ?? defaultProvince?.id ?? null);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load farmer data.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (provinceId === null) return;

    let active = true;
    getFarmerChiefdoms(token, provinceId)
      .then((nextChiefdoms) => {
        if (active) setChiefdomData({ provinceId, chiefdoms: nextChiefdoms });
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load chiefdoms.');
        }
      })
      .finally(() => {
        if (active) {
          setLoadingChiefdomProvinceId((current) =>
            current === provinceId ? null : current,
          );
        }
      });
    return () => {
      active = false;
    };
  }, [provinceId, token]);

  const refreshFarmers = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      setFarmers(await getFarmers(token));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to refresh farmers.');
    } finally {
      setIsRefreshing(false);
    }
  }, [token]);

  const refreshScreen = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const [nextProvinces, nextFarmers] = await Promise.all([
        getFarmerProvinces(token),
        getFarmers(token),
      ]);
      const defaultProvince = nextProvinces.find(
        (province) => province.id === provinceId,
      ) ?? nextProvinces.find((province) => province.name === 'Eastern Province')
        ?? nextProvinces[0];
      setProvinces(nextProvinces);
      setFarmers(nextFarmers);
      setProvinceId(defaultProvince?.id ?? null);
      if (defaultProvince) {
        setChiefdomData({
          provinceId: defaultProvince.id,
          chiefdoms: await getFarmerChiefdoms(token, defaultProvince.id),
        });
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to refresh farmer data.');
    } finally {
      setIsRefreshing(false);
    }
  }, [provinceId, token]);

  const selectedProvince = provinces.find((province) => province.id === provinceId);
  const chiefdoms = chiefdomData?.provinceId === provinceId ? chiefdomData.chiefdoms : [];
  const selectedChiefdom = chiefdoms.find((chiefdom) => chiefdom.id === chiefdomId);
  const isLoadingChiefdoms = provinceId !== null && loadingChiefdomProvinceId === provinceId;

  const openReview = () => {
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Enter the farmer’s full name.');
      return;
    }
    if (!/^\+232\d{8}$/.test(phoneNumber.trim())) {
      setFormError('Enter a valid +232 phone number with 8 digits.');
      return;
    }
    if (!selectedProvince || !selectedChiefdom) {
      setFormError('Select a province and a chiefdom from that province.');
      return;
    }
    if (!district.trim()) {
      setFormError('Enter the farmer’s district.');
      return;
    }
    if (!community.trim() || !cooperativeName.trim()) {
      setFormError('Enter the farmer’s community and cooperative.');
      return;
    }
    if (!profilePhoto) {
      setFormError('Take or upload a profile photo before continuing.');
      return;
    }
    setReviewing(true);
  };

  const submitFarmer = async () => {
    if (!provinceId || !chiefdomId || !profilePhoto) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const input = {
        fullName,
        phoneNumber,
        provinceId,
        chiefdomId,
        district,
        community,
        profilePhotoUrl: profilePhoto.secureUrl,
        profilePhotoPublicId: profilePhoto.publicId,
        cooperativeName,
      };
      const farmer = editingFarmer
        ? await updateFarmer(token, editingFarmer.id, input)
        : await createFarmer(token, input);
      setQueuedFarmerName(null);
      setQueuedFarmerNeedsReview(false);
      setFarmers((current) => editingFarmer
        ? current.map((item) => item.id === farmer.id ? farmer : item)
        : [farmer, ...current.filter((item) => item.id !== farmer.id)]);
      setSubmittedFarmer(farmer);
      setReviewing(false);
    } catch (submitError) {
      if (submitError instanceof OfflineMutationQueuedError) {
        setQueuedFarmerName(fullName.trim());
        setQueuedFarmerNeedsReview(submitError.needsReview);
        setReviewing(false);
        return;
      }
      setFormError(
        submitError instanceof Error
          ? submitError.message
          : editingFarmer
            ? 'Unable to update farmer.'
            : 'Unable to register farmer.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const registerAnother = () => {
    setFullName('');
    setPhoneNumber('');
    setDistrict('');
    setCommunity('');
    setCooperativeName('');
    setProfilePhoto(null);
    setChiefdomId(null);
    setSubmittedFarmer(null);
    setQueuedFarmerName(null);
    setQueuedFarmerNeedsReview(false);
    setEditingFarmer(null);
    setReviewing(false);
    setFormError(null);
    const defaultProvince = provinces.find(
      (province) => province.name === 'Eastern Province',
    ) ?? provinces[0];
    if (defaultProvince && defaultProvince.id !== provinceId) {
      setLoadingChiefdomProvinceId(defaultProvince.id);
    }
    setProvinceId(defaultProvince?.id ?? null);
  };

  const openRegistrationModal = () => {
    registerAnother();
    setIsRegistrationModalOpen(true);
  };

  const closeRegistrationModal = () => {
    if (isSubmitting) return;
    setIsRegistrationModalOpen(false);
    setReviewing(false);
    setSubmittedFarmer(null);
    setQueuedFarmerName(null);
    setQueuedFarmerNeedsReview(false);
    setEditingFarmer(null);
    setFormError(null);
  };

  const openEditModal = (farmer: FarmerRecord) => {
    setFarmerToView(null);
    setEditingFarmer(farmer);
    setFullName(farmer.fullName);
    setPhoneNumber(farmer.phoneNumber);
    setDistrict(farmer.district ?? '');
    setCommunity(farmer.community);
    setCooperativeName(farmer.cooperativeName);
    setProfilePhoto({
      secureUrl: farmer.profilePhotoUrl,
      publicId: farmer.profilePhotoPublicId,
    });
    setSubmittedFarmer(null);
    setReviewing(false);
    setFormError(null);
    if (chiefdomData?.provinceId !== farmer.provinceId) {
      setLoadingChiefdomProvinceId(farmer.provinceId);
    }
    setProvinceId(farmer.provinceId);
    setChiefdomId(farmer.chiefdomId);
    setIsRegistrationModalOpen(true);
  };

  const closeDeleteConfirmation = () => {
    if (isDeletingFarmer) return;
    setFarmerToDelete(null);
    setDeleteError(null);
  };

  const confirmDeleteFarmer = async () => {
    if (!farmerToDelete) return;
    setIsDeletingFarmer(true);
    setDeleteError(null);
    try {
      await deleteFarmerRecord(token, farmerToDelete.id);
      setFarmers((current) => current.filter((item) => item.id !== farmerToDelete.id));
      setFarmerToView(null);
      setFarmerToDelete(null);
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error ? deleteFailure.message : 'Unable to delete farmer.',
      );
    } finally {
      setIsDeletingFarmer(false);
    }
  };

  const verifyFarmer = async (farmerId: string) => {
    setVerifyingFarmerId(farmerId);
    setReviewError(null);
    try {
      const farmer = await updateFarmerVerification(token, farmerId, 'verified');
      setFarmers((current) => current.map((item) => item.id === farmer.id ? farmer : item));
      setFarmerToView((current) => current?.id === farmer.id ? farmer : current);
    } catch (reviewFailure) {
      setReviewError(reviewFailure instanceof Error ? reviewFailure.message : 'Unable to verify farmer.');
    } finally {
      setVerifyingFarmerId(null);
    }
  };

  const closeFarmerDetails = () => {
    setFarmerToView(null);
    setReviewError(null);
  };

  const openRejectionModal = (farmer: FarmerRecord) => {
    setFarmerToReject(farmer);
    setRejectionReason('');
    setReviewError(null);
  };

  const closeRejectionModal = () => {
    if (isSubmittingReview) return;
    setFarmerToReject(null);
    setRejectionReason('');
    setReviewError(null);
  };

  const rejectFarmer = async () => {
    if (!farmerToReject) return;
    const reason = rejectionReason.trim();
    if (!reason) {
      setReviewError('Enter a reason for rejecting this farmer.');
      return;
    }

    setIsSubmittingReview(true);
    setReviewError(null);
    try {
      const farmer = await updateFarmerVerification(
        token,
        farmerToReject.id,
        'rejected',
        reason,
      );
      setFarmers((current) => current.map((item) => item.id === farmer.id ? farmer : item));
      setFarmerToView((current) => current?.id === farmer.id ? farmer : current);
      setFarmerToReject(null);
      setRejectionReason('');
      setReviewError(null);
    } catch (reviewFailure) {
      setReviewError(reviewFailure instanceof Error ? reviewFailure.message : 'Unable to reject farmer.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.blue} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {error && (
        <View accessibilityLiveRegion="polite" style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={isRefreshing}
            onPress={() => void refreshScreen()}>
            <Text style={styles.retryLabel}>{isRefreshing ? 'Retrying…' : 'Retry'}</Text>
          </Pressable>
        </View>
      )}

      {!canCreate && (
        <View style={styles.readOnlyNotice}>
          <MaterialDesignIcons color={colors.blue} name="eye-outline" size={20} />
          <Text style={styles.readOnlyText}>
            You have permission to view farmer records, but not to register them.
          </Text>
        </View>
      )}

      <View style={styles.directorySection}>
        <View style={styles.directoryHeading}>
          <View>
            <Text style={styles.sectionTitle}>Registered farmers</Text>
            <Text style={styles.sectionDescription}>{farmers.length} farmer records</Text>
          </View>
          <View style={styles.directoryActions}>
            {canCreate && (
              <Pressable
                accessibilityRole="button"
                onPress={openRegistrationModal}
                style={styles.addButton}>
                <MaterialDesignIcons color={colors.white} name="plus" size={18} />
                <Text style={styles.addButtonLabel}>Add farmer</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh farmer list"
              disabled={isRefreshing}
              onPress={() => void refreshFarmers()}
              style={styles.refreshButton}>
              {isRefreshing ? (
                <ActivityIndicator color={colors.blue} />
              ) : (
                <MaterialDesignIcons color={colors.blue} name="refresh" size={20} />
              )}
            </Pressable>
          </View>
        </View>
        {farmers.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No farmers registered yet</Text>
            <Text style={styles.emptyText}>Submitted farmer profiles will appear here.</Text>
          </View>
        ) : (
          <View style={styles.farmerList}>
            {farmers.map((farmer) => (
              <View key={farmer.id} style={styles.farmerCard}>
                <Image source={{ uri: farmer.profilePhotoUrl }} style={styles.farmerPhoto} />
                <View style={styles.farmerCopy}>
                  <Text numberOfLines={1} style={styles.farmerName}>{farmer.fullName}</Text>
                  <Text numberOfLines={1} style={styles.farmerMeta}>{farmer.phoneNumber}</Text>
                  <Text numberOfLines={1} style={styles.farmerMeta}>
                    {farmer.chiefdomName}, {farmer.provinceName}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      farmer.verificationStatus === 'verified'
                        ? styles.verifiedBadge
                        : farmer.verificationStatus === 'rejected'
                          ? styles.rejectedBadge
                          : styles.pendingBadge,
                    ]}>
                    <Text
                      style={[
                        styles.statusLabel,
                        farmer.verificationStatus === 'verified' && styles.verifiedLabel,
                      ]}>
                      {farmer.verificationStatus === 'verified'
                        ? 'Verified Cocoa Farmer'
                        : farmer.verificationStatus === 'rejected'
                          ? 'Rejected'
                          : 'Pending verification'}
                    </Text>
                  </View>
                  {farmer.verificationStatus === 'rejected' && farmer.rejectionReason && (
                    <Text style={styles.rejectionReason}>
                      Rejection reason: {farmer.rejectionReason}
                    </Text>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View details for ${farmer.fullName}`}
                    onPress={() => {
                      setReviewError(null);
                      setFarmerToView(farmer);
                    }}
                    style={styles.detailsButton}>
                    <Text style={styles.detailsButtonLabel}>View full record</Text>
                    <MaterialDesignIcons color={colors.blue} name="chevron-right" size={18} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      <Modal
        animationType="slide"
        onRequestClose={closeRegistrationModal}
        transparent
        visible={isRegistrationModalOpen}>
        <View style={styles.registrationModalBackdrop}>
          <View style={styles.registrationModal}>
            <View style={styles.registrationModalHeader}>
              <Text style={styles.registrationModalTitle}>
                {submittedFarmer || queuedFarmerName
                  ? editingFarmer
                    ? 'Farmer updated'
                    : queuedFarmerName
                      ? 'Saved offline'
                      : 'Registration submitted'
                  : editingFarmer
                    ? reviewing
                      ? 'Review changes'
                      : 'Edit farmer'
                    : reviewing
                      ? 'Review registration'
                      : 'Add farmer'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close registration"
                disabled={isSubmitting}
                onPress={closeRegistrationModal}
                style={styles.modalCloseButton}>
                <MaterialDesignIcons color={colors.dark} name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.registrationModalContent}
              keyboardShouldPersistTaps="handled">
              {submittedFarmer || queuedFarmerName ? (
                <View style={styles.successCard}>
                  <View style={styles.successIcon}>
                    <MaterialDesignIcons color={colors.green} name="check" size={28} />
                  </View>
                  <Text style={styles.successTitle}>
                    {queuedFarmerName
                      ? queuedFarmerNeedsReview
                        ? 'Farmer needs review'
                        : 'Farmer saved on this device'
                      : editingFarmer
                        ? 'Farmer updated'
                        : 'Farmer registered'}
                  </Text>
                  <Text style={styles.successText}>
                    {queuedFarmerName
                      ? queuedFarmerNeedsReview
                        ? `Check the server for ${queuedFarmerName} before retrying this record.`
                        : `${queuedFarmerName} will sync when a connection is available.`
                      : editingFarmer
                        ? `${submittedFarmer?.fullName} was updated and returned to pending verification.`
                        : `${submittedFarmer?.fullName} is pending admin verification.`}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (editingFarmer && submittedFarmer) {
                        const savedFarmer = submittedFarmer;
                        closeRegistrationModal();
                        setFarmerToView(savedFarmer);
                      } else {
                        registerAnother();
                      }
                    }}
                    style={styles.primaryButton}>
                    <Text style={styles.primaryButtonLabel}>
                      {editingFarmer ? 'Return to farmer record' : 'Register another farmer'}
                    </Text>
                  </Pressable>
                </View>
              ) : reviewing ? (
                <View style={styles.section}>
                  <Text style={styles.sectionDescription}>
                    {editingFarmer
                      ? 'Review the updated details before saving. Changes return the record to pending verification.'
                      : 'Verify the details below before submitting this farmer to the database.'}
                  </Text>
                  <View style={styles.reviewCard}>
                    <View style={styles.reviewHeader}>
                      <Image
                        accessibilityLabel="Gocofa logo"
                        resizeMode="contain"
                        source={require('../../../assets/images/GOCOFA.png')}
                        style={styles.logo}
                      />
                      <View style={styles.reviewBrandText}>
                        <Text style={styles.reviewBrand}>GOCOFA</Text>
                        <Text style={styles.reviewSubtitle}>FARMER REGISTRATION</Text>
                      </View>
                    </View>
                    <View style={styles.reviewDivider} />
                    {profilePhoto && (
                      <Image
                        accessibilityLabel={`${fullName} profile photo`}
                        source={{ uri: getCloudinaryImageUrl(profilePhoto.secureUrl, 320) }}
                        style={styles.reviewPhoto}
                      />
                    )}
                    <InfoRow label="Full name" value={fullName.trim()} />
                    <InfoRow label="Contact phone" value={phoneNumber.trim()} />
                    <InfoRow label="Province" value={selectedProvince?.name ?? ''} />
                    <InfoRow label="Chiefdom" value={selectedChiefdom?.name ?? ''} />
                    <InfoRow label="Community" value={community.trim()} />
                    <InfoRow label="District" value={district.trim()} />
                    <InfoRow label="Cooperative" value={cooperativeName.trim()} />
                    <View style={styles.reviewStamp}>
                      <Text style={styles.reviewStampText}>
                        {editingFarmer ? 'REVIEW BEFORE SAVING' : 'VERIFY BEFORE SUBMITTING'}
                      </Text>
                    </View>
                  </View>
                  {formError && (
                    <Text accessibilityLiveRegion="polite" style={styles.formError}>
                      {formError}
                    </Text>
                  )}
                  <View style={styles.buttonRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setReviewing(false)}
                      style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonLabel}>Edit details</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      onPress={() => void submitFarmer()}
                      style={[
                        styles.primaryButton,
                        styles.reviewSubmitButton,
                        isSubmitting && styles.disabledButton,
                      ]}>
                      {isSubmitting ? (
                        <ActivityIndicator color={colors.white} />
                      ) : (
                        <Text style={styles.primaryButtonLabel}>
                          {editingFarmer ? 'Save changes' : 'Submit registration'}
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.section}>
                  <Text style={styles.sectionDescription}>
                    {editingFarmer
                      ? 'Update the farmer’s information and profile photo.'
                      : 'Enter the farmer’s details, then review the registration before saving.'}
                  </Text>

                  <View style={styles.field}>
                    <Text style={styles.label}>Full name</Text>
                    <TextInput
                      autoCapitalize="words"
                      maxLength={120}
                      onChangeText={setFullName}
                      placeholder="Farmer’s full name"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={fullName}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Contact phone number</Text>
                    <TextInput
                      keyboardType="phone-pad"
                      maxLength={12}
                      onChangeText={setPhoneNumber}
                      placeholder="+23276123456"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={phoneNumber}
                    />
                    <Text style={styles.hint}>Use the +232 country code followed by 8 digits.</Text>
                  </View>

                  <SelectField
                    disabled={provinces.length === 0}
                    label="Province"
                    onSelect={(value) => {
                      if (value !== provinceId) setLoadingChiefdomProvinceId(value);
                      else return;
                      setProvinceId(value);
                      setChiefdomId(null);
                      setFormError(null);
                    }}
                    options={provinces.map((province) => ({ value: province.id, label: province.name }))}
                    placeholder="Select province"
                    value={provinceId}
                  />

                  <SelectField
                    disabled={provinceId === null || isLoadingChiefdoms || chiefdoms.length === 0}
                    label="Chiefdom"
                    loading={isLoadingChiefdoms}
                    onSelect={(value) => {
                      setChiefdomId(value);
                      setFormError(null);
                    }}
                    options={chiefdoms.map((chiefdom) => ({ value: chiefdom.id, label: chiefdom.name }))}
                    placeholder={provinceId === null ? 'Select a province first' : 'Select chiefdom'}
                    value={chiefdomId}
                  />

                  <View style={styles.field}>
                    <Text style={styles.label}>District</Text>
                    <TextInput
                      autoCapitalize="words"
                      maxLength={100}
                      onChangeText={setDistrict}
                      placeholder="Enter district"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={district}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Community</Text>
                    <TextInput
                      autoCapitalize="words"
                      maxLength={160}
                      onChangeText={setCommunity}
                      placeholder="Enter community"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={community}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Cooperative</Text>
                    <TextInput
                      autoCapitalize="words"
                      maxLength={160}
                      onChangeText={setCooperativeName}
                      placeholder="Enter cooperative name"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      value={cooperativeName}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Profile photo</Text>
                    <Text style={styles.hint}>Take a new photo or upload an existing image.</Text>
                    <CloudinaryImageUploader
                      imageUrl={profilePhoto?.secureUrl ? getCloudinaryImageUrl(profilePhoto.secureUrl, 512) : undefined}
                      label="Upload photo"
                      onUploaded={setProfilePhoto}
                      token={token}
                    />
                  </View>

                  {formError && (
                    <Text accessibilityLiveRegion="polite" style={styles.formError}>
                      {formError}
                    </Text>
                  )}
                  <Pressable accessibilityRole="button" onPress={openReview} style={styles.primaryButton}>
                    <Text style={styles.primaryButtonLabel}>
                      {editingFarmer ? 'Review changes' : 'Review registration'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={closeFarmerDetails}
        transparent
        visible={farmerToView !== null}>
        <View style={styles.modalBackdrop}>
          <View style={styles.farmerDetailsModal}>
            <View style={styles.detailsModalHeader}>
              <Text style={styles.detailsModalTitle}>Farmer record</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close farmer record"
                onPress={closeFarmerDetails}
                style={styles.modalCloseButton}>
                <MaterialDesignIcons color={colors.dark} name="close" size={22} />
              </Pressable>
            </View>
            {farmerToView && (
              <ScrollView
                contentContainerStyle={styles.farmerDetailsContent}
                keyboardShouldPersistTaps="handled">
                <Image
                  accessibilityLabel={`${farmerToView.fullName} profile photo`}
                  source={{ uri: farmerToView.profilePhotoUrl }}
                  style={styles.detailsPhoto}
                />
                <Text style={styles.detailsFarmerName}>{farmerToView.fullName}</Text>
                <View
                  style={[
                    styles.statusBadge,
                    farmerToView.verificationStatus === 'verified'
                      ? styles.verifiedBadge
                      : farmerToView.verificationStatus === 'rejected'
                        ? styles.rejectedBadge
                        : styles.pendingBadge,
                  ]}>
                  <Text
                    style={[
                      styles.statusLabel,
                      farmerToView.verificationStatus === 'verified' && styles.verifiedLabel,
                    ]}>
                    {farmerToView.verificationStatus === 'verified'
                      ? 'Verified Cocoa Farmer'
                      : farmerToView.verificationStatus === 'rejected'
                        ? 'Rejected'
                        : 'Pending verification'}
                  </Text>
                </View>
                <InfoRow label="Contact phone" value={farmerToView.phoneNumber} />
                <InfoRow label="Province" value={farmerToView.provinceName} />
                <InfoRow label="District" value={farmerToView.district ?? 'Not recorded'} />
                <InfoRow label="Chiefdom" value={farmerToView.chiefdomName} />
                <InfoRow label="Community" value={farmerToView.community} />
                <InfoRow label="Cooperative" value={farmerToView.cooperativeName} />
                <InfoRow label="Submitted" value={farmerToView.createdAt} />
                {farmerToView.verificationStatus === 'rejected' && farmerToView.rejectionReason && (
                  <View style={styles.detailsReason}>
                    <Text style={styles.detailsReasonTitle}>Rejection reason</Text>
                    <Text style={styles.rejectionReason}>{farmerToView.rejectionReason}</Text>
                  </View>
                )}
                {reviewError && (
                  <Text accessibilityLiveRegion="polite" style={styles.formError}>
                    {reviewError}
                  </Text>
                )}
                {isAdmin && farmerToView.verificationStatus === 'pending' && (
                  <View style={styles.reviewActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={verifyingFarmerId !== null}
                      onPress={() => void verifyFarmer(farmerToView.id)}
                      style={[
                        styles.verifyButton,
                        verifyingFarmerId !== null && styles.disabledButton,
                      ]}>
                      {verifyingFarmerId === farmerToView.id ? (
                        <ActivityIndicator color={colors.white} size="small" />
                      ) : (
                        <Text style={styles.reviewActionLabel}>Verify farmer</Text>
                      )}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={verifyingFarmerId !== null}
                      onPress={() => openRejectionModal(farmerToView)}
                      style={[
                        styles.rejectButton,
                        verifyingFarmerId !== null && styles.disabledButton,
                      ]}>
                      <Text style={styles.rejectButtonLabel}>Reject farmer</Text>
                    </Pressable>
                  </View>
                )}
                {(canUpdate || canDelete) && (
                  <View style={styles.crudActions}>
                    {canUpdate && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openEditModal(farmerToView)}
                        style={styles.editButton}>
                        <MaterialDesignIcons color={colors.blue} name="pencil-outline" size={17} />
                        <Text style={styles.editButtonLabel}>Edit record</Text>
                      </Pressable>
                    )}
                    {canDelete && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setDeleteError(null);
                          setFarmerToDelete(farmerToView);
                        }}
                        style={styles.deleteButton}>
                        <MaterialDesignIcons color={colors.red} name="delete-outline" size={17} />
                        <Text style={styles.deleteButtonLabel}>Delete</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={closeDeleteConfirmation}
        transparent
        visible={farmerToDelete !== null}>
        <View style={styles.modalBackdrop}>
          <View style={styles.deleteConfirmation}>
            <Text style={styles.modalTitle}>Delete farmer record?</Text>
            <Text style={styles.sectionDescription}>
              This permanently deletes {farmerToDelete?.fullName ?? 'this farmer'} from the directory.
            </Text>
            {deleteError && (
              <Text accessibilityLiveRegion="polite" style={styles.formError}>
                {deleteError}
              </Text>
            )}
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isDeletingFarmer}
                onPress={closeDeleteConfirmation}
                style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonLabel}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isDeletingFarmer}
                onPress={() => void confirmDeleteFarmer()}
                style={[styles.dangerButton, isDeletingFarmer && styles.disabledButton]}>
                {isDeletingFarmer ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryButtonLabel}>Delete record</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={closeRejectionModal}
        transparent
        visible={isAdmin && farmerToReject !== null}>
        <View style={styles.modalBackdrop}>
          <View style={styles.rejectionModal}>
            <Text style={styles.modalTitle}>Reject {farmerToReject?.fullName}</Text>
            <Text style={styles.sectionDescription}>
              Add a reason visible to users with read and create access and to admins.
            </Text>
            <TextInput
              accessibilityLabel="Rejection reason"
              maxLength={1000}
              multiline
              onChangeText={setRejectionReason}
              placeholder="Explain why this registration is rejected"
              placeholderTextColor={colors.muted}
              style={styles.rejectionInput}
              textAlignVertical="top"
              value={rejectionReason}
            />
            {reviewError && (
              <Text accessibilityLiveRegion="polite" style={styles.formError}>
                {reviewError}
              </Text>
            )}
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isSubmittingReview}
                onPress={closeRejectionModal}
                style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonLabel}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isSubmittingReview || rejectionReason.trim().length === 0}
                onPress={() => void rejectFarmer()}
                style={[
                  styles.dangerButton,
                  (isSubmittingReview || rejectionReason.trim().length === 0) && styles.disabledButton,
                ]}>
                {isSubmittingReview ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryButtonLabel}>Reject farmer</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function SelectField({
  disabled,
  label,
  loading = false,
  onSelect,
  options,
  placeholder,
  value,
}: {
  disabled: boolean;
  label: string;
  loading?: boolean;
  onSelect: (value: number) => void;
  options: Option[];
  placeholder: string;
  value: number | null;
}) {
  const [visible, setVisible] = useState(false);
  const selectedOption = options.find((option) => option.value === value);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedOption?.label ?? placeholder}`}
        accessibilityState={{ disabled, expanded: visible }}
        disabled={disabled}
        onPress={() => setVisible(true)}
        style={[styles.select, disabled && styles.selectDisabled]}>
        <Text style={selectedOption ? styles.selectText : styles.selectPlaceholder}>
          {loading ? 'Loading…' : selectedOption?.label ?? placeholder}
        </Text>
        {loading ? (
          <ActivityIndicator color={colors.blue} size="small" />
        ) : (
          <MaterialDesignIcons color={colors.muted} name="chevron-down" size={20} />
        )}
      </Pressable>
      <Modal
        animationType="fade"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}>
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close options"
            onPress={() => setVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Select {label.toLowerCase()}</Text>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.optionList}>
              {options.map((option) => (
                <Pressable
                  accessibilityRole="button"
                  key={option.value}
                  onPress={() => {
                    onSelect(option.value);
                    setVisible(false);
                  }}
                  style={styles.option}>
                  <Text style={styles.optionText}>{option.label}</Text>
                  {option.value === value && (
                    <MaterialDesignIcons color={colors.blue} name="check" size={20} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 20,
  },
  loading: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: 16,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  sectionTitle: {
    color: colors.dark,
    fontSize: 18,
    fontWeight: '700',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  field: {
    gap: 7,
  },
  label: {
    color: colors.dark,
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 15,
  },
  hint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  select: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  selectDisabled: {
    backgroundColor: colors.background,
    opacity: 0.75,
  },
  selectText: {
    flex: 1,
    color: colors.dark,
    fontSize: 15,
  },
  selectPlaceholder: {
    flex: 1,
    color: colors.muted,
    fontSize: 15,
  },
  primaryButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  primaryButtonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.65,
  },
  formError: {
    color: colors.red,
    fontSize: 13,
    lineHeight: 18,
  },
  errorBox: {
    gap: 8,
    padding: 14,
    borderRadius: 13,
    backgroundColor: '#FEF3F2',
  },
  errorText: {
    color: colors.red,
    fontSize: 13,
    lineHeight: 18,
  },
  retryLabel: {
    color: colors.blue,
    fontSize: 13,
    fontWeight: '700',
  },
  reviewCard: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#C9D4E5',
    borderRadius: 12,
    backgroundColor: colors.white,
    shadowColor: '#17243A',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  reviewHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 58,
    height: 52,
  },
  reviewBrandText: {
    gap: 4,
  },
  reviewBrand: {
    color: colors.blue,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  reviewSubtitle: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  reviewDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  reviewPhoto: {
    width: 110,
    height: 110,
    alignSelf: 'center',
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 5,
  },
  infoLabel: {
    flex: 1,
    color: colors.muted,
    fontSize: 13,
  },
  infoValue: {
    flex: 1.4,
    color: colors.dark,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  reviewStamp: {
    alignSelf: 'center',
    marginTop: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E8B4AA',
    borderRadius: 6,
    transform: [{ rotate: '-2deg' }],
  },
  reviewStampText: {
    color: '#A13B2E',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.white,
  },
  secondaryButtonLabel: {
    color: colors.blue,
    fontSize: 14,
    fontWeight: '700',
  },
  reviewSubmitButton: {
    flex: 1.4,
  },
  successCard: {
    alignItems: 'center',
    gap: 10,
    padding: 22,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#B8E3CD',
    backgroundColor: colors.white,
  },
  successIcon: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: '#E8F7EF',
  },
  successTitle: {
    color: colors.dark,
    fontSize: 19,
    fontWeight: '700',
  },
  successText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  readOnlyNotice: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    padding: 14,
    borderRadius: 13,
    backgroundColor: '#EAF0FC',
  },
  readOnlyText: {
    flex: 1,
    color: colors.blue,
    fontSize: 13,
    lineHeight: 19,
  },
  directorySection: {
    gap: 12,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  directoryHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  directoryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  addButtonLabel: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  refreshButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  emptyState: {
    gap: 6,
    alignItems: 'center',
    paddingVertical: 25,
    borderRadius: 14,
    backgroundColor: colors.background,
  },
  emptyTitle: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
  },
  farmerList: {
    gap: 10,
  },
  farmerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 10,
    borderRadius: 13,
    backgroundColor: colors.background,
  },
  farmerPhoto: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  farmerCopy: {
    flex: 1,
    gap: 3,
  },
  farmerName: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  farmerMeta: {
    color: colors.muted,
    fontSize: 12,
  },
  detailsButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#EAF0FC',
  },
  detailsButtonLabel: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  statusBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
  },
  pendingBadge: {
    backgroundColor: '#FFF4E5',
  },
  verifiedBadge: {
    backgroundColor: '#E8F7EF',
  },
  rejectedBadge: {
    backgroundColor: '#FEF3F2',
  },
  statusLabel: {
    color: colors.dark,
    fontSize: 11,
    fontWeight: '700',
  },
  verifiedLabel: {
    color: colors.green,
    fontWeight: '900',
  },
  rejectionReason: {
    marginTop: 3,
    color: colors.red,
    fontSize: 12,
    lineHeight: 18,
  },
  reviewActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  crudActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  editButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#EAF0FC',
  },
  editButtonLabel: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  deleteButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#FEF3F2',
  },
  deleteButtonLabel: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '700',
  },
  verifyButton: {
    minHeight: 36,
    minWidth: 82,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.green,
  },
  reviewActionLabel: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  rejectButton: {
    minHeight: 36,
    minWidth: 82,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.red,
    backgroundColor: colors.white,
  },
  rejectButtonLabel: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '700',
  },
  registrationModalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(23, 36, 58, 0.48)',
  },
  registrationModal: {
    width: '100%',
    maxHeight: '92%',
    overflow: 'hidden',
    borderRadius: 20,
    backgroundColor: colors.white,
  },
  registrationModalHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingLeft: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  registrationModalTitle: {
    flex: 1,
    color: colors.dark,
    fontSize: 17,
    fontWeight: '700',
  },
  modalCloseButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  farmerDetailsModal: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  detailsModalHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  detailsModalTitle: {
    flex: 1,
    color: colors.dark,
    fontSize: 17,
    fontWeight: '700',
  },
  farmerDetailsContent: {
    gap: 12,
    padding: 18,
  },
  detailsPhoto: {
    width: 140,
    height: 140,
    alignSelf: 'center',
    borderRadius: 16,
    backgroundColor: colors.background,
  },
  detailsFarmerName: {
    color: colors.dark,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  detailsReason: {
    gap: 5,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF3F2',
  },
  detailsReasonTitle: {
    color: colors.red,
    fontSize: 13,
    fontWeight: '700',
  },
  registrationModalContent: {
    gap: 14,
    padding: 16,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(23, 36, 58, 0.42)',
  },
  modalSheet: {
    width: '100%',
    maxHeight: '75%',
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  rejectionModal: {
    width: '100%',
    maxWidth: 480,
    gap: 12,
    padding: 20,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  deleteConfirmation: {
    width: '100%',
    maxWidth: 420,
    gap: 12,
    padding: 20,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  rejectionInput: {
    minHeight: 130,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    color: colors.dark,
    fontSize: 14,
  },
  dangerButton: {
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: colors.red,
  },
  modalTitle: {
    marginBottom: 8,
    color: colors.dark,
    fontSize: 17,
    fontWeight: '700',
  },
  optionList: {
    maxHeight: 450,
  },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionText: {
    color: colors.dark,
    fontSize: 14,
  },
});
