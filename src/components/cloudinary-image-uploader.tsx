import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import * as ImagePicker from 'expo-image-picker';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { CloudinaryImage, ImageUploadScope } from '@/lib/cloudinary-api';
import { uploadImage } from '@/lib/cloudinary-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#D9E1ED',
  background: '#F6F8FC',
  white: '#FFFFFF',
  red: '#B42318',
};

type CloudinaryImageUploaderProps = {
  token: string;
  imageUrl?: string | null;
  label?: string;
  scope?: ImageUploadScope;
  variant?: 'default' | 'avatar';
  onUploaded: (image: CloudinaryImage) => void | Promise<void>;
};

export function CloudinaryImageUploader({
  token,
  imageUrl,
  label = 'Choose an image',
  scope = 'farmer',
  variant = 'default',
  onUploaded,
}: CloudinaryImageUploaderProps) {
  const [selectedPreview, setSelectedPreview] = useState<{
    basedOnUrl: string | null;
    uri: string;
  } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isAvatarActionsOpen, setIsAvatarActionsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUri =
    selectedPreview?.basedOnUrl === (imageUrl ?? null)
      ? selectedPreview.uri
      : imageUrl ?? null;

  const selectAndUpload = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(
          permission.canAskAgain
            ? source === 'camera'
              ? 'Camera access is needed to take a photo.'
              : 'Photo library access is needed to choose an image.'
            : source === 'camera'
              ? 'Allow camera access in Settings to take a photo.'
              : 'Allow photo library access in Settings to choose an image.',
        );
        return;
      }

      const selection =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.82,
              allowsEditing: false,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.82,
              allowsEditing: false,
            });
      if (selection.canceled) return;

      const asset = selection.assets[0];
      if (!asset || (asset.mimeType && !asset.mimeType.startsWith('image/'))) {
        throw new Error('Choose a supported image file.');
      }

      setSelectedPreview({ basedOnUrl: imageUrl ?? null, uri: asset.uri });
      setIsUploading(true);
      const uploadedImage = await uploadImage(token, asset, scope);
      await onUploaded(uploadedImage);
      setSelectedPreview({
        basedOnUrl: imageUrl ?? null,
        uri: uploadedImage.secureUrl.startsWith('offline://')
          ? asset.uri
          : uploadedImage.secureUrl,
      });
    } catch (uploadError) {
      setSelectedPreview(null);
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload this image.');
    } finally {
      setIsUploading(false);
    }
  };

  if (variant === 'avatar') {
    return (
      <View style={styles.avatarContainer}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatarPreview}>
            {previewUri ? (
              <Image accessibilityLabel="Profile photo" source={{ uri: previewUri }} style={styles.avatarImage} />
            ) : (
              <MaterialDesignIcons color={colors.muted} name="account-outline" size={44} />
            )}
            {isUploading && (
              <View style={styles.avatarUploadOverlay}>
                <ActivityIndicator color={colors.white} />
              </View>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isAvatarActionsOpen ? 'Close profile photo options' : 'Edit profile photo'}
            disabled={isUploading}
            onPress={() => setIsAvatarActionsOpen((open) => !open)}
            style={styles.avatarEditButton}>
            <MaterialDesignIcons color={colors.white} name={isUploading ? 'loading' : 'pencil'} size={18} />
          </Pressable>
        </View>
        {isAvatarActionsOpen && (
          <View style={styles.avatarActions}>
            <Pressable
              accessibilityRole="button"
              disabled={isUploading}
              onPress={() => {
                setIsAvatarActionsOpen(false);
                void selectAndUpload('library');
              }}
              style={styles.avatarActionButton}>
              <MaterialDesignIcons color={colors.blue} name="image-outline" size={18} />
              <Text style={styles.avatarActionLabel}>Choose photo</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={isUploading}
              onPress={() => {
                setIsAvatarActionsOpen(false);
                void selectAndUpload('camera');
              }}
              style={styles.avatarActionButton}>
              <MaterialDesignIcons color={colors.blue} name="camera-outline" size={18} />
              <Text style={styles.avatarActionLabel}>Take photo</Text>
            </Pressable>
          </View>
        )}
        {error && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.preview}>
        {previewUri ? (
          <Image accessibilityLabel="Selected image preview" source={{ uri: previewUri }} style={styles.image} />
        ) : (
          <View style={styles.emptyPreview}>
            <MaterialDesignIcons color={colors.muted} name="image-outline" size={30} />
            <Text style={styles.emptyLabel}>No image selected</Text>
          </View>
        )}
        {isUploading && (
          <View style={styles.uploadOverlay}>
            <ActivityIndicator color={colors.white} />
            <Text style={styles.uploadLabel}>Uploading…</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={isUploading}
          onPress={() => void selectAndUpload('library')}
          style={[styles.button, styles.actionButton, isUploading && styles.buttonDisabled]}>
          <MaterialDesignIcons
            color={colors.white}
            name={isUploading ? 'loading' : 'cloud-upload-outline'}
            size={19}
          />
          <Text style={styles.buttonLabel}>{isUploading ? 'Uploading…' : label}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={isUploading}
          onPress={() => void selectAndUpload('camera')}
          style={[styles.button, styles.cameraButton, isUploading && styles.buttonDisabled]}>
          <MaterialDesignIcons color={colors.blue} name="camera-outline" size={19} />
          <Text style={styles.cameraButtonLabel}>Take photo</Text>
        </Pressable>
      </View>

      {error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    width: '100%',
  },
  avatarContainer: {
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarPreview: {
    width: 112,
    height: 112,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 56,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarUploadOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(23, 36, 58, 0.58)',
  },
  avatarEditButton: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.blue,
  },
  avatarActions: {
    flexDirection: 'row',
    gap: 10,
  },
  avatarActionButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  avatarActionLabel: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  preview: {
    width: '100%',
    minHeight: 180,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  image: {
    width: '100%',
    height: 220,
    resizeMode: 'cover',
  },
  emptyPreview: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyLabel: {
    color: colors.muted,
    fontSize: 13,
  },
  uploadOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(23, 36, 58, 0.58)',
  },
  uploadLabel: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  button: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  actionButton: {
    flex: 1,
  },
  cameraButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  cameraButtonLabel: {
    color: colors.blue,
    fontSize: 14,
    fontWeight: '700',
  },
  error: {
    color: colors.red,
    fontSize: 13,
    lineHeight: 18,
  },
});
