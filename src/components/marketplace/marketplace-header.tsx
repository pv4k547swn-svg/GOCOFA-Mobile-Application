import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { Link } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { AuthUser } from '@/lib/auth-api';
import { getCloudinaryImageUrl } from '@/lib/cloudinary-api';

type MarketplaceHeaderProps = {
  accountState: 'checking' | 'guest' | 'user';
  profile: AuthUser | null;
  backgroundColor: string;
  borderColor: string;
  brandColor: string;
  primaryColor: string;
  raisedColor: string;
  textColor: string;
  onOpenSettings: () => void;
};

export function MarketplaceHeader({
  accountState,
  profile,
  backgroundColor,
  borderColor,
  brandColor,
  primaryColor,
  raisedColor,
  textColor,
  onOpenSettings,
}: MarketplaceHeaderProps) {
  const styles = useMemo(() => StyleSheet.create({
    container: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingHorizontal: 18,
      borderBottomWidth: 1,
      borderBottomColor: borderColor,
      backgroundColor,
    },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    brandText: { color: brandColor, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
    signIn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: raisedColor },
    signInText: { color: primaryColor, fontSize: 13, fontWeight: '700' },
    profileButton: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 190 },
    avatar: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderRadius: 18,
      borderWidth: 1,
      borderColor,
      backgroundColor: raisedColor,
    },
    avatarImage: { width: '100%', height: '100%' },
    profileName: { flexShrink: 1, color: textColor, fontSize: 12, fontWeight: '700' },
  }), [backgroundColor, borderColor, brandColor, primaryColor, raisedColor, textColor]);

  return (
    <View style={styles.container}>
      <View style={styles.brand}>
        <MaterialDesignIcons color={brandColor} name="storefront-outline" size={23} />
        <Text style={styles.brandText}>GOCOFA MARKETPLACE</Text>
      </View>
      {accountState === 'guest' ? (
        <Link asChild href="/">
          <Pressable accessibilityRole="link" style={styles.signIn}>
            <Text style={styles.signInText}>Sign in</Text>
          </Pressable>
        </Link>
      ) : accountState === 'user' && profile ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open settings for ${profile.fullName}`}
          onPress={onOpenSettings}
          style={styles.profileButton}>
          <View style={styles.avatar}>
            {profile.profilePhoto?.secureUrl ? (
              <Image
                source={{ uri: getCloudinaryImageUrl(profile.profilePhoto.secureUrl, 128) }}
                style={styles.avatarImage}
              />
            ) : (
              <MaterialDesignIcons color={primaryColor} name="account-outline" size={22} />
            )}
          </View>
          <Text numberOfLines={1} style={styles.profileName}>{profile.fullName}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
