import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AnimatedLauncher } from '@/components/animated-launcher';
import { OfflineStatus } from '@/components/offline-status';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts([
    {
      fontFamily: 'Inter',
      fontDefinitions: [
        { path: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'), weight: 400 },
        { path: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'), weight: 600 },
        { path: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'), weight: 700 },
        { path: require('@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf'), weight: 800 },
        { path: require('@expo-google-fonts/inter/900Black/Inter_900Black.ttf'), weight: 900 },
      ],
    },
  ]);

  const handleLayout = useCallback(() => {
    void SplashScreen.hideAsync();
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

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
