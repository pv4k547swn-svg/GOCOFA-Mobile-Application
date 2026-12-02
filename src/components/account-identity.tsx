import { Image, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { getCloudinaryImageUrl } from '@/lib/cloudinary-api';

export function AccountIdentity({
  fullName,
  photoUrl,
}: {
  fullName: string;
  photoUrl?: string | null;
}) {
  return (
    <View accessible accessibilityLabel={`Signed in as ${fullName}`} style={styles.container}>
      <View style={styles.avatar}>
        {photoUrl ? (
          <Image
            accessibilityLabel={`${fullName}'s profile photo`}
            source={{ uri: getCloudinaryImageUrl(photoUrl, 128) }}
            style={styles.photo}
          />
        ) : (
          <MaterialDesignIcons color="#123C91" name="account-outline" size={21} />
        )}
      </View>
      <Text numberOfLines={1} style={styles.name}>{fullName}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    maxWidth: 165,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatar: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D9E1ED',
    backgroundColor: '#EEF3FB',
  },
  photo: { width: '100%', height: '100%' },
  name: {
    flexShrink: 1,
    color: '#17243A',
    fontSize: 12,
    fontWeight: '700',
  },
});
