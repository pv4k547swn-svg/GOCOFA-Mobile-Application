import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { CloudinaryImageUploader } from '@/components/cloudinary-image-uploader';
import { FarmBoundaryMap } from '@/components/admin/farm-boundary-map';
import { getCloudinaryImageUrl, type CloudinaryImage } from '@/lib/cloudinary-api';
import {
  createFarm,
  deleteFarm,
  getFarms,
  updateFarm,
  updateFarmVerification,
} from '@/lib/farm-api';
import type { FarmInput, FarmRecord, GpsPoint } from '@/lib/farm-api';
import {
  createLocalFarmerRecord,
  createFarmer,
  getFarmerChiefdoms,
  getFarmerProvinces,
  getFarmers,
} from '@/lib/farmer-api';
import type {
  FarmerChiefdom,
  FarmerProvince,
  FarmerRecord,
} from '@/lib/farmer-api';
import { captureCurrentLocation } from '@/lib/current-location';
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

type FarmMappingScreenProps = {
  token: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReadFarmers: boolean;
  canCreateFarmer: boolean;
  isAdmin: boolean;
};

type SelectOption = {
  value: number;
  label: string;
};

function calculateAreaHectares(points: GpsPoint[]) {
  if (points.length < 3) return 0;
  const earthRadiusMeters = 6_371_008.8;
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const currentLatitude = current.latitude * Math.PI / 180;
    const nextLatitude = next.latitude * Math.PI / 180;
    const longitudeDifference = (next.longitude - current.longitude) * Math.PI / 180;
    area += longitudeDifference * (
      2 + Math.sin(currentLatitude) + Math.sin(nextLatitude)
    );
  }
  return Math.abs(area * earthRadiusMeters ** 2 / 2) / 10_000;
}

function formatCoordinates(point: GpsPoint) {
  return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
}

export function FarmMappingScreen({
  token,
  canCreate,
  canUpdate,
  canDelete,
  canReadFarmers,
  canCreateFarmer,
  isAdmin,
}: FarmMappingScreenProps) {
  const [farms, setFarms] = useState<FarmRecord[]>([]);
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [provinces, setProvinces] = useState<FarmerProvince[]>([]);
  const [chiefdoms, setChiefdoms] = useState<FarmerChiefdom[]>([]);
  const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);
  const [boundary, setBoundary] = useState<GpsPoint[]>([]);
  const [farmLocation, setFarmLocation] = useState<GpsPoint | null>(null);
  const [photos, setPhotos] = useState<Pick<CloudinaryImage, 'secureUrl' | 'publicId'>[]>([]);
  const [currentLocation, setCurrentLocation] = useState<GpsPoint | null>(null);
  const [selectedProvinceId, setSelectedProvinceId] = useState<number | null>(null);
  const [selectedChiefdomId, setSelectedChiefdomId] = useState<number | null>(null);
  const [newFarmerName, setNewFarmerName] = useState('');
  const [newFarmerPhone, setNewFarmerPhone] = useState('');
  const [newFarmerDistrict, setNewFarmerDistrict] = useState('');
  const [newFarmerCommunity, setNewFarmerCommunity] = useState('');
  const [newFarmerCooperative, setNewFarmerCooperative] = useState('');
  const [newFarmerPhoto, setNewFarmerPhoto] = useState<
    Pick<CloudinaryImage, 'secureUrl' | 'publicId'> | null
  >(null);
  const [editingFarm, setEditingFarm] = useState<FarmRecord | null>(null);
  const [farmToView, setFarmToView] = useState<FarmRecord | null>(null);
  const [farmToDelete, setFarmToDelete] = useState<FarmRecord | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isFarmerFormOpen, setIsFarmerFormOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCapturingLocation, setIsCapturingLocation] = useState(false);
  const [isCreatingFarmer, setIsCreatingFarmer] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const chiefdomRequestId = useRef(0);

  const refresh = useCallback(async (initial = false) => {
    if (initial) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);
    try {
      const [nextFarms, nextFarmers, nextProvinces] = await Promise.all([
        getFarms(token),
        canReadFarmers ? getFarmers(token) : Promise.resolve([]),
        canCreateFarmer ? getFarmerProvinces(token) : Promise.resolve([]),
      ]);
      setFarms(nextFarms);
      setFarmers(nextFarmers);
      setProvinces(nextProvinces);
      const defaultProvince = nextProvinces.find(
        (province) => province.name === 'Eastern Province',
      ) ?? nextProvinces[0];
      setSelectedProvinceId(defaultProvince?.id ?? null);
      setChiefdoms(
        canCreateFarmer && defaultProvince
          ? await getFarmerChiefdoms(token, defaultProvince.id)
          : [],
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load farm records.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [canCreateFarmer, canReadFarmers, token]);

  useEffect(() => {
    void Promise.resolve().then(() => refresh(true));
  }, [refresh]);

  const changeProvince = async (provinceId: number) => {
    const requestId = ++chiefdomRequestId.current;
    setSelectedProvinceId(provinceId);
    setSelectedChiefdomId(null);
    setFormError(null);
    try {
      const nextChiefdoms = await getFarmerChiefdoms(token, provinceId);
      if (requestId === chiefdomRequestId.current) setChiefdoms(nextChiefdoms);
    } catch (loadError) {
      if (requestId === chiefdomRequestId.current) {
        setFormError(loadError instanceof Error ? loadError.message : 'Unable to load chiefdoms.');
      }
    }
  };

  const openNewFarm = () => {
    setEditingFarm(null);
    setSelectedFarmerId(farmers[0]?.id ?? null);
    setBoundary([]);
    setFarmLocation(null);
    setCurrentLocation(null);
    setPhotos([]);
    setFormError(null);
    setIsFarmerFormOpen(false);
    setIsFormOpen(true);
  };

  const openEditFarm = (farm: FarmRecord) => {
    setEditingFarm(farm);
    setSelectedFarmerId(farm.farmerId);
    setBoundary(farm.boundary);
    setFarmLocation({ latitude: farm.latitude, longitude: farm.longitude });
    setCurrentLocation({ latitude: farm.latitude, longitude: farm.longitude });
    setPhotos(farm.photos.map(({ secureUrl, publicId }) => ({ secureUrl, publicId })));
    setFormError(null);
    setIsFarmerFormOpen(false);
    setIsFormOpen(true);
  };

  const captureLocation = async () => {
    setIsCapturingLocation(true);
    setFormError(null);
    try {
      const location = await captureCurrentLocation();
      const point = {
        latitude: location.latitude,
        longitude: location.longitude,
      };
      setCurrentLocation(point);
      setBoundary((current) => [...current, point]);
    } catch (locationError) {
      setFormError(
        locationError instanceof Error
          ? locationError.message
          : 'Unable to capture the current GPS location.',
      );
    } finally {
      setIsCapturingLocation(false);
    }
  };

  const captureFarmLocation = async () => {
    setIsCapturingLocation(true);
    setFormError(null);
    try {
      const location = await captureCurrentLocation();
      const point = {
        latitude: location.latitude,
        longitude: location.longitude,
      };
      setFarmLocation(point);
      setCurrentLocation(point);
    } catch (locationError) {
      setFormError(
        locationError instanceof Error
          ? locationError.message
          : 'Unable to capture the farm GPS location.',
      );
    } finally {
      setIsCapturingLocation(false);
    }
  };

  const addMapPoint = (point: GpsPoint) => {
    setBoundary((current) => [...current, point]);
  };

  const submitFarm = async () => {
    setFormError(null);
    if (!selectedFarmerId) {
      setFormError('Select a farmer or register a new farmer before saving the farm.');
      return;
    }
    if (!farmLocation) {
      setFormError('Capture the farm GPS location before saving.');
      return;
    }
    if (boundary.length < 3) {
      setFormError('Capture or place at least 3 boundary points on the farm map.');
      return;
    }
    if (photos.length === 0) {
      setFormError('Upload at least one farm photo.');
      return;
    }
    const input: FarmInput = {
      farmerId: selectedFarmerId,
      latitude: farmLocation.latitude,
      longitude: farmLocation.longitude,
      boundary,
      photos,
    };
    setIsSubmitting(true);
    try {
      const farm = editingFarm
        ? await updateFarm(token, editingFarm.id, input)
        : await createFarm(token, input);
      setFarms((current) => editingFarm
        ? current.map((item) => item.id === farm.id ? farm : item)
        : [farm, ...current]);
      setIsFormOpen(false);
      setEditingFarm(null);
      setFormError(null);
    } catch (submitError) {
      if (submitError instanceof OfflineMutationQueuedError) {
        setFormError(null);
        setIsFormOpen(false);
        setEditingFarm(null);
        return;
      }
      setFormError(submitError instanceof Error ? submitError.message : 'Unable to save farm.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitNewFarmer = async () => {
    if (!selectedProvinceId || !selectedChiefdomId || !newFarmerPhoto) {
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
      setIsFarmerFormOpen(false);
      setNewFarmerName('');
      setNewFarmerPhone('');
      setNewFarmerDistrict('');
      setNewFarmerCommunity('');
      setNewFarmerCooperative('');
      setNewFarmerPhoto(null);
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

  const reviewFarm = async (status: 'verified' | 'rejected') => {
    if (!farmToView) return;
    const reason = rejectionReason.trim();
    if (status === 'rejected' && !reason) {
      setFormError('Enter a reason for rejecting this farm.');
      return;
    }
    setIsReviewing(true);
    setFormError(null);
    try {
      const farm = await updateFarmVerification(
        token,
        farmToView.id,
        status,
        status === 'rejected' ? reason : undefined,
      );
      setFarms((current) => current.map((item) => item.id === farm.id ? farm : item));
      setFarmToView(farm);
      setShowRejectForm(false);
      setRejectionReason('');
    } catch (reviewError) {
      setFormError(reviewError instanceof Error ? reviewError.message : 'Unable to review farm.');
    } finally {
      setIsReviewing(false);
    }
  };

  const removeFarm = async () => {
    if (!farmToDelete) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await deleteFarm(token, farmToDelete.id);
      setFarms((current) => current.filter((farm) => farm.id !== farmToDelete.id));
      setFarmToDelete(null);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete farm.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedChiefdoms = chiefdoms.filter(
    (item) => item.provinceId === selectedProvinceId,
  );
  const area = calculateAreaHectares(boundary);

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
          <Pressable disabled={isRefreshing} onPress={() => void refresh()}>
            <Text style={styles.retryLabel}>{isRefreshing ? 'Retrying…' : 'Retry'}</Text>
          </Pressable>
        </View>
      )}
      {!canReadFarmers && (
        <View style={styles.notice}>
          <MaterialDesignIcons color={colors.blue} name="information-outline" size={20} />
          <Text style={styles.noticeText}>
            Farmer records are hidden because you do not have Farmer Management read access.
            Register a farmer only if they are not already registered.
          </Text>
        </View>
      )}
      <View style={styles.sectionHeading}>
        <View style={styles.headingCopy}>
          <Text style={styles.sectionTitle}>Farm records</Text>
          <Text style={styles.sectionDescription}>{farms.length} mapped farms</Text>
        </View>
        <View style={styles.headingActions}>
          {canCreate && (
            <Pressable accessibilityRole="button" onPress={openNewFarm} style={styles.addButton}>
              <MaterialDesignIcons color={colors.white} name="plus" size={19} />
              <Text style={styles.addButtonText}>Add farm</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityLabel="Refresh farm list"
            accessibilityRole="button"
            disabled={isRefreshing}
            onPress={() => void refresh()}
            style={styles.refreshButton}>
            {isRefreshing ? (
              <ActivityIndicator color={colors.blue} />
            ) : (
              <MaterialDesignIcons color={colors.blue} name="refresh" size={21} />
            )}
          </Pressable>
        </View>
      </View>
      {farms.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialDesignIcons color={colors.blue} name="map-marker-radius-outline" size={32} />
          <Text style={styles.emptyTitle}>No farms mapped yet</Text>
          <Text style={styles.emptyDescription}>
            {canCreate
              ? 'Add a farm, capture its GPS boundary, and submit it for verification.'
              : 'Farm records will appear here when they are registered.'}
          </Text>
        </View>
      ) : (
        <View style={styles.farmList}>
          {farms.map((farm) => (
            <View key={farm.id} style={styles.farmCard}>
              {farm.photos[0] ? (
                <Image source={{ uri: getCloudinaryImageUrl(farm.photos[0].secureUrl, 320) }} style={styles.farmPhoto} />
              ) : null}
              <View style={styles.farmCardContent}>
                <View style={styles.farmTitleRow}>
                  <Text style={styles.farmCode}>{farm.farmCode}</Text>
                  <StatusBadge status={farm.verificationStatus} />
                </View>
                <Text style={styles.farmerName}>{farm.farmerName}</Text>
                <Text style={styles.farmMeta}>{farm.areaHectares.toFixed(4)} hectares</Text>
                {farm.verificationStatus === 'rejected' && farm.rejectionReason && (
                  <Text style={styles.rejectionReason}>
                    Rejection reason: {farm.rejectionReason}
                  </Text>
                )}
                <View style={styles.cardActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setFarmToView(farm);
                      setFormError(null);
                    }}
                    style={styles.detailsButton}>
                    <Text style={styles.detailsButtonText}>View full record</Text>
                    <MaterialDesignIcons color={colors.blue} name="chevron-right" size={18} />
                  </Pressable>
                  {canUpdate && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${farm.farmCode}`}
                      onPress={() => openEditFarm(farm)}
                      style={styles.iconButton}>
                      <MaterialDesignIcons color={colors.blue} name="pencil-outline" size={19} />
                    </Pressable>
                  )}
                  {canDelete && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${farm.farmCode}`}
                      onPress={() => setFarmToDelete(farm)}
                      style={styles.iconButton}>
                      <MaterialDesignIcons color={colors.red} name="delete-outline" size={19} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!isSubmitting) setIsFormOpen(false);
        }}
        visible={isFormOpen}>
        <FarmModalFrame>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{editingFarm ? 'Edit farm' : 'Register a farm'}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close farm form"
              disabled={isSubmitting}
              hitSlop={8}
              onPress={() => setIsFormOpen(false)}
              style={styles.closeButton}>
              <MaterialDesignIcons color={colors.dark} name="close" size={22} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            {editingFarm && (
              <View style={styles.codeNotice}>
                <Text style={styles.codeLabel}>Farm ID</Text>
                <Text style={styles.codeValue}>{editingFarm.farmCode}</Text>
              </View>
            )}
            <Text style={styles.fieldLabel}>Link a farmer</Text>
            {editingFarm && !canReadFarmers ? (
              <View style={[styles.farmerOption, styles.farmerOptionSelected]}>
                <Text style={styles.farmerOptionNameSelected}>{editingFarm.farmerName}</Text>
                <Text style={styles.farmerOptionMeta}>Existing linked farmer</Text>
              </View>
            ) : canReadFarmers && farmers.length > 0 ? (
              <View style={styles.farmerOptions}>
                {farmers.map((farmer) => (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selectedFarmerId === farmer.id }}
                    key={farmer.id}
                    onPress={() => setSelectedFarmerId(farmer.id)}
                    style={[
                      styles.farmerOption,
                      selectedFarmerId === farmer.id && styles.farmerOptionSelected,
                    ]}>
                    <Text style={[
                      styles.farmerOptionName,
                      selectedFarmerId === farmer.id && styles.farmerOptionNameSelected,
                    ]}>
                      {farmer.fullName}
                    </Text>
                    <Text style={styles.farmerOptionMeta}>{farmer.phoneNumber}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.helpText}>
                {canReadFarmers
                  ? 'No farmers were found. Register the farmer below to continue.'
                  : 'Farmer list access is required to select an existing farmer.'}
              </Text>
            )}
            {canCreateFarmer && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsFarmerFormOpen((open) => !open)}
                style={styles.secondaryButton}>
                <MaterialDesignIcons color={colors.blue} name="account-plus-outline" size={18} />
                <Text style={styles.secondaryButtonText}>
                  {isFarmerFormOpen ? 'Close farmer registration' : 'Register a new farmer'}
                </Text>
              </Pressable>
            )}
            {isFarmerFormOpen && canCreateFarmer && (
              <View style={styles.inlineFarmerForm}>
                <Text style={styles.subheading}>New farmer details</Text>
                <TextInput
                  onChangeText={setNewFarmerName}
                  placeholder="Full name"
                  style={styles.input}
                  value={newFarmerName}
                />
                <TextInput
                  keyboardType="phone-pad"
                  onChangeText={setNewFarmerPhone}
                  placeholder="+23276123456"
                  style={styles.input}
                  value={newFarmerPhone}
                />
                <SelectField
                  label="Province"
                  onSelect={(value) => void changeProvince(value)}
                  options={provinces.map((province) => ({
                    value: province.id,
                    label: province.name,
                  }))}
                  value={selectedProvinceId}
                />
                <SelectField
                  label="Chiefdom"
                  onSelect={setSelectedChiefdomId}
                  options={selectedChiefdoms.map((chiefdom) => ({
                    value: chiefdom.id,
                    label: chiefdom.name,
                  }))}
                  value={selectedChiefdomId}
                />
                <TextInput
                  onChangeText={setNewFarmerDistrict}
                  placeholder="District"
                  style={styles.input}
                  value={newFarmerDistrict}
                />
                <TextInput
                  onChangeText={setNewFarmerCommunity}
                  placeholder="Community"
                  style={styles.input}
                  value={newFarmerCommunity}
                />
                <TextInput
                  onChangeText={setNewFarmerCooperative}
                  placeholder="Cooperative"
                  style={styles.input}
                  value={newFarmerCooperative}
                />
                <CloudinaryImageUploader
                  label="Upload farmer photo"
                  onUploaded={(image) => setNewFarmerPhoto(image)}
                  scope="farmer"
                  token={token}
                />
                {newFarmerPhoto && (
                  <Text style={styles.successText}>Farmer photo uploaded.</Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={isCreatingFarmer}
                  onPress={() => void submitNewFarmer()}
                  style={[styles.primaryButton, isCreatingFarmer && styles.disabledButton]}>
                  {isCreatingFarmer
                    ? <ActivityIndicator color={colors.white} />
                    : <Text style={styles.primaryButtonText}>Create and select farmer</Text>}
                </Pressable>
              </View>
            )}

            <View style={styles.sectionDivider} />
            <Text style={styles.fieldLabel}>Farm geolocation</Text>
            <Text style={styles.helpText}>
              Capture the farm location separately from its boundary points.
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={isCapturingLocation}
              onPress={() => void captureFarmLocation()}
              style={[styles.secondaryButton, isCapturingLocation && styles.disabledButton]}>
              {isCapturingLocation
                ? <ActivityIndicator color={colors.blue} />
                : <MaterialDesignIcons color={colors.blue} name="crosshairs-gps" size={18} />}
              <Text style={styles.secondaryButtonText}>
                {isCapturingLocation ? 'Capturing…' : farmLocation ? 'Capture again' : 'Capture farm location'}
              </Text>
            </Pressable>
            {farmLocation && (
              <View style={styles.farmLocationPanel}>
                <Text style={styles.coordinate}>Latitude: {farmLocation.latitude.toFixed(7)}</Text>
                <Text style={styles.coordinate}>Longitude: {farmLocation.longitude.toFixed(7)}</Text>
              </View>
            )}

            <View style={styles.sectionDivider} />
            <Text style={styles.fieldLabel}>Farm boundary</Text>
            <FarmBoundaryMap
              center={farmLocation ?? currentLocation}
              editable
              onAddPoint={addMapPoint}
              points={boundary}
            />
            <View style={styles.mapActions}>
              <Pressable
                accessibilityRole="button"
                disabled={isCapturingLocation}
                onPress={() => void captureLocation()}
                style={[styles.secondaryButton, styles.mapActionButton]}>
                {isCapturingLocation
                  ? <ActivityIndicator color={colors.blue} />
                  : <MaterialDesignIcons color={colors.blue} name="crosshairs-gps" size={18} />}
                <Text style={styles.secondaryButtonText}>
                  {isCapturingLocation ? 'Capturing…' : 'Capture GPS point'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={boundary.length === 0}
                onPress={() => setBoundary((current) => current.slice(0, -1))}
                style={[styles.removePointButton, boundary.length === 0 && styles.disabledButton]}>
                <Text style={styles.removePointText}>Undo point</Text>
              </Pressable>
            </View>
            <Text style={styles.pointCount}>
              {boundary.length} point{boundary.length === 1 ? '' : 's'} · Tap the map or walk the
              boundary and capture a GPS point at each corner.
            </Text>
            {boundary.length > 0 && (
              <View style={styles.coordinates}>
                {boundary.map((point, index) => (
                  <Text key={`${point.latitude}:${point.longitude}:${index}`} style={styles.coordinate}>
                    {index + 1}. {formatCoordinates(point)}
                  </Text>
                ))}
              </View>
            )}
            <View style={styles.areaPanel}>
              <Text style={styles.areaLabel}>Estimated farm size</Text>
              <Text style={styles.areaValue}>{area.toFixed(4)} ha</Text>
              <Text style={styles.areaHelp}>The API recalculates the saved area from GPS points.</Text>
            </View>

            <View style={styles.sectionDivider} />
            <Text style={styles.fieldLabel}>Farm photos</Text>
            <Text style={styles.helpText}>Upload 1–5 photos of the farm before submitting.</Text>
            {photos.map((photo) => (
              <View key={photo.publicId} style={styles.photoRow}>
                <Image source={{ uri: getCloudinaryImageUrl(photo.secureUrl, 320) }} style={styles.photoThumbnail} />
                <Text numberOfLines={1} style={styles.photoName}>{photo.publicId}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove farm photo"
                  onPress={() => setPhotos((current) =>
                    current.filter((item) => item.publicId !== photo.publicId))}
                  style={styles.iconButton}>
                  <MaterialDesignIcons color={colors.red} name="close" size={19} />
                </Pressable>
              </View>
            ))}
            {photos.length < 5 && (
              <CloudinaryImageUploader
                key={`${editingFarm?.id ?? 'new'}-${photos.length}`}
                label="Upload farm photo"
                onUploaded={(image) => setPhotos((current) => [
                  ...current,
                  { secureUrl: image.secureUrl, publicId: image.publicId },
                ])}
                scope="farm"
                token={token}
              />
            )}
            {formError && (
              <Text accessibilityLiveRegion="polite" style={styles.errorText}>{formError}</Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => void submitFarm()}
              style={[styles.primaryButton, isSubmitting && styles.disabledButton]}>
              {isSubmitting
                ? <ActivityIndicator color={colors.white} />
                : <Text style={styles.primaryButtonText}>
                    {editingFarm ? 'Save changes and resubmit' : 'Submit farm for verification'}
                  </Text>}
            </Pressable>
          </ScrollView>
        </FarmModalFrame>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => {
          setFarmToView(null);
          setFormError(null);
        }}
        visible={farmToView !== null}>
        {farmToView && (
          <FarmModalFrame>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Farm record</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close farm record"
                hitSlop={8}
                onPress={() => {
                  setFarmToView(null);
                  setFormError(null);
                }}
                style={styles.closeButton}>
                <MaterialDesignIcons color={colors.dark} name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.farmTitleRow}>
                <Text style={styles.detailFarmCode}>{farmToView.farmCode}</Text>
                <StatusBadge status={farmToView.verificationStatus} />
              </View>
              <Text style={styles.detailName}>{farmToView.farmerName}</Text>
              <Text style={styles.detailMeta}>
                {farmToView.areaHectares.toFixed(4)} hectares · {farmToView.boundary.length} GPS points
              </Text>
              <Text style={styles.detailMeta}>
                Farm location: {formatCoordinates(farmToView)}
              </Text>
              <FarmBoundaryMap
                center={{ latitude: farmToView.latitude, longitude: farmToView.longitude }}
                editable={false}
                onAddPoint={() => {}}
                points={farmToView.boundary}
              />
              {farmToView.boundary.map((point, index) => (
                <Text key={`${point.latitude}:${point.longitude}:${index}`} style={styles.coordinate}>
                  {index + 1}. {formatCoordinates(point)}
                </Text>
              ))}
              <View style={styles.detailPhotos}>
                {farmToView.photos.map((photo) => (
                  <Image key={photo.publicId} source={{ uri: getCloudinaryImageUrl(photo.secureUrl, 800) }} style={styles.detailPhoto} />
                ))}
              </View>
              {farmToView.verificationStatus === 'rejected' && farmToView.rejectionReason && (
                <View style={styles.reasonPanel}>
                  <Text style={styles.reasonTitle}>Rejection reason</Text>
                  <Text style={styles.reasonText}>{farmToView.rejectionReason}</Text>
                </View>
              )}
              {isAdmin && farmToView.verificationStatus === 'pending' && (
                <View style={styles.reviewActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isReviewing}
                    onPress={() => void reviewFarm('verified')}
                    style={styles.verifyButton}>
                    {isReviewing
                      ? <ActivityIndicator color={colors.white} />
                      : <Text style={styles.primaryButtonText}>Verify farm</Text>}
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
                <View style={styles.inlineFarmerForm}>
                  <Text style={styles.fieldLabel}>Reason for rejection</Text>
                  <TextInput
                    multiline
                    onChangeText={setRejectionReason}
                    placeholder="Explain what needs to be corrected"
                    style={[styles.input, styles.multilineInput]}
                    value={rejectionReason}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={isReviewing}
                    onPress={() => void reviewFarm('rejected')}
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
          </FarmModalFrame>
        )}
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setFarmToDelete(null)}
        transparent
        visible={farmToDelete !== null}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.modalTitle}>Delete farm?</Text>
            <Text style={styles.helpText}>
              This permanently deletes {farmToDelete?.farmCode} and its farm photos.
            </Text>
            {error && <Text style={styles.errorText}>{error}</Text>}
            <View style={styles.reviewActions}>
              <Pressable
                disabled={isSubmitting}
                onPress={() => setFarmToDelete(null)}
                style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={isSubmitting}
                onPress={() => void removeFarm()}
                style={styles.rejectButton}>
                <Text style={styles.rejectButtonText}>
                  {isSubmitting ? 'Deleting…' : 'Delete farm'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function FarmModalFrame({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider style={styles.modalScreen}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.modalScreen}>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function StatusBadge({ status }: { status: FarmRecord['verificationStatus'] }) {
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
  onSelect,
  options,
  value,
}: {
  label: string;
  onSelect: (value: number) => void;
  options: SelectOption[];
  value: number | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <View style={styles.selectField}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? `Select ${label.toLowerCase()}`}`}
        onPress={() => setIsOpen(true)}
        style={styles.selectButton}>
        <Text style={selected ? styles.selectText : styles.selectPlaceholder}>
          {selected?.label ?? `Select ${label.toLowerCase()}`}
        </Text>
        <MaterialDesignIcons color={colors.muted} name="chevron-down" size={20} />
      </Pressable>
      <Modal animationType="fade" onRequestClose={() => setIsOpen(false)} transparent visible={isOpen}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.optionSheet}>
            <Text style={styles.modalTitle}>Select {label.toLowerCase()}</Text>
            <ScrollView>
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
                  {value === option.value && (
                    <MaterialDesignIcons color={colors.blue} name="check" size={19} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
            <Pressable onPress={() => setIsOpen(false)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
  errorBox: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FEE4E2',
  },
  errorText: { color: colors.red, fontSize: 13, lineHeight: 19 },
  retryLabel: { color: colors.blue, fontWeight: '700' },
  notice: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    padding: 13,
    borderRadius: 14,
    backgroundColor: '#EEF3FB',
  },
  noticeText: { flex: 1, color: colors.dark, fontSize: 13, lineHeight: 19 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingCopy: { flex: 1, gap: 4 },
  sectionTitle: { color: colors.dark, fontSize: 20, fontWeight: '800' },
  sectionDescription: { color: colors.muted, fontSize: 13 },
  headingActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  addButtonText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  refreshButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  emptyState: {
    alignItems: 'center',
    gap: 8,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  emptyTitle: { color: colors.dark, fontSize: 16, fontWeight: '700' },
  emptyDescription: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  farmList: { gap: 12 },
  farmCard: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  farmPhoto: { width: '100%', height: 170, backgroundColor: colors.background },
  farmCardContent: { gap: 8, padding: 14 },
  farmTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  farmCode: { color: colors.blue, fontSize: 16, fontWeight: '800' },
  farmerName: { color: colors.dark, fontSize: 15, fontWeight: '700' },
  farmMeta: { color: colors.muted, fontSize: 13 },
  rejectionReason: { color: colors.red, fontSize: 13, lineHeight: 19 },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  detailsButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#EEF3FB',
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
    position: 'relative',
    zIndex: 1,
    elevation: 1,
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
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalContent: { gap: 14, padding: 18, paddingBottom: 36 },
  codeNotice: { padding: 13, borderRadius: 12, backgroundColor: '#EEF3FB' },
  codeLabel: { color: colors.muted, fontSize: 12 },
  codeValue: { color: colors.blue, fontSize: 17, fontWeight: '800', marginTop: 3 },
  fieldLabel: { color: colors.dark, fontSize: 14, fontWeight: '700' },
  farmerOptions: { gap: 8 },
  farmerOption: {
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  farmerOptionSelected: { borderColor: colors.blue, backgroundColor: '#EEF3FB' },
  farmerOptionName: { color: colors.dark, fontSize: 14, fontWeight: '700' },
  farmerOptionNameSelected: { color: colors.blue },
  farmerOptionMeta: { color: colors.muted, fontSize: 12, marginTop: 3 },
  helpText: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  secondaryButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  secondaryButtonText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  inlineFarmerForm: {
    gap: 11,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.background,
  },
  subheading: { color: colors.dark, fontSize: 15, fontWeight: '800' },
  input: {
    minHeight: 48,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 14,
  },
  selectField: { gap: 6 },
  selectButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  selectText: { color: colors.dark, fontSize: 14 },
  selectPlaceholder: { color: colors.muted, fontSize: 14 },
  confirmBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(23, 36, 58, 0.48)',
  },
  optionSheet: {
    width: '100%',
    maxHeight: '80%',
    gap: 12,
    padding: 18,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  selectOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sectionDivider: { height: 1, backgroundColor: colors.border, marginVertical: 3 },
  mapActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mapActionButton: { flex: 1 },
  removePointButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#FEE4E2',
  },
  removePointText: { color: colors.red, fontSize: 13, fontWeight: '700' },
  disabledButton: { opacity: 0.55 },
  pointCount: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  coordinates: { gap: 5 },
  farmLocationPanel: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: '#EEF3FB' },
  coordinate: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  areaPanel: {
    gap: 4,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#EEF3FB',
  },
  areaLabel: { color: colors.muted, fontSize: 12 },
  areaValue: { color: colors.blue, fontSize: 24, fontWeight: '800' },
  areaHelp: { color: colors.muted, fontSize: 12 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  photoThumbnail: { width: 52, height: 52, borderRadius: 10, backgroundColor: colors.background },
  photoName: { flex: 1, color: colors.dark, fontSize: 12 },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  successText: { color: colors.green, fontSize: 13 },
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 },
  verifiedBadge: { backgroundColor: '#DCFCE7' },
  rejectedBadge: { backgroundColor: '#FEE4E2' },
  pendingBadge: { backgroundColor: '#FEF0C7' },
  statusText: { fontSize: 11, fontWeight: '800' },
  verifiedText: { color: colors.green },
  rejectedText: { color: colors.red },
  pendingText: { color: '#93370D' },
  detailFarmCode: { color: colors.blue, fontSize: 22, fontWeight: '900' },
  detailName: { color: colors.dark, fontSize: 18, fontWeight: '800' },
  detailMeta: { color: colors.muted, fontSize: 14 },
  detailPhotos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  detailPhoto: { width: 104, height: 104, borderRadius: 12, backgroundColor: colors.background },
  reasonPanel: { gap: 5, padding: 13, borderRadius: 12, backgroundColor: '#FEE4E2' },
  reasonTitle: { color: colors.red, fontSize: 13, fontWeight: '800' },
  reasonText: { color: colors.dark, fontSize: 13, lineHeight: 19 },
  reviewActions: { flexDirection: 'row', gap: 8 },
  verifyButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.green,
  },
  rejectButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#FEE4E2',
  },
  rejectButtonText: { color: colors.red, fontSize: 13, fontWeight: '800' },
  multilineInput: { minHeight: 92, textAlignVertical: 'top', paddingTop: 12 },
  confirmCard: {
    width: '100%',
    gap: 13,
    padding: 18,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
});
