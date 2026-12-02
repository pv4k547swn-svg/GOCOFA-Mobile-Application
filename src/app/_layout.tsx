import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AnimatedLauncher } from '@/components/animated-launcher';
import { OfflineStatus } from '@/components/offline-status';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const handleLayout = useCallback(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <SafeAreaProvider>
      <View onLayout={handleLayout} style={styles.container}>
        <OfflineStatus />
        <Stack screenOptions={{ headerShown: false }} />
        <AnimatedLauncher />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
