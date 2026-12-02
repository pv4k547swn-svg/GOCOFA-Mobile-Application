import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { useRouter } from 'expo-router';
import { AccountIdentity } from '@/components/account-identity';

import { AuthApiError, getCurrentUser } from '@/lib/auth-api';
import type { AuthUser } from '@/lib/auth-api';
import {
  clearAuthSession,
  getAuthSession,
  getSignedInHomeRoute,
} from '@/lib/auth-session';
import { AdminSidebar } from '@/components/admin/admin-sidebar';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { adminModules, getAdminModuleReadPermissionKey } from '@/lib/admin-modules';

const logo = require('../../assets/images/GOCOFA.png');

export default function HomeScreen() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const availableModules = adminModules.filter((module) =>
    user?.permissions.includes(getAdminModuleReadPermissionKey(module.id)),
  );

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const session = await getAuthSession();
        if (!session) {
          router.replace('/');
          return;
        }
        const profile = await getCurrentUser(session.token);
        if (active) {
          if (profile.role === 'admin' || profile.role === 'user') {
            router.replace(getSignedInHomeRoute(profile.role));
            return;
          }
          setUser(profile);
        }
      } catch (loadError) {
        if (loadError instanceof AuthApiError && loadError.status === 401) {
          try {
            await clearAuthSession();
            router.replace('/');
          } catch (clearError) {
            if (active) {
              setError(
                clearError instanceof Error
                  ? clearError.message
                  : 'Unable to clear the expired session.',
              );
            }
          }
          return;
        }
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load your profile.');
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = useCallback(async () => {
    setIsSigningOut(true);
    setError(null);
    try {
      await clearAuthSession();
      router.replace('/');
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Unable to sign out.');
      setIsSigningOut(false);
    }
  }, [router]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <AdminSidebar
        dashboardRoute="/home"
        isAdmin={false}
        isSigningOut={isSigningOut}
        onClose={() => setIsNavigationOpen(false)}
        onSignOut={handleSignOut}
        permissions={user?.permissions}
        view="dashboard"
        visible={isNavigationOpen}
      />
      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#123C91" size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isNavigationOpen ? 'Close navigation menu' : 'Open navigation menu'}
              accessibilityState={{ expanded: isNavigationOpen }}
              onPress={() => setIsNavigationOpen((isOpen) => !isOpen)}
              style={styles.menuButton}>
              <MaterialDesignIcons color="#123C91" name="menu" size={25} />
            </Pressable>
            {__DEV__ ? (
              <Text style={styles.eyebrow}>GOCOFA</Text>
            ) : (
              <Image
                accessibilityLabel="Gocofa logo"
                resizeMode="contain"
                source={logo}
                style={styles.productionLogo}
              />
            )}
            {user && (
              <AccountIdentity
                fullName={user.fullName}
                photoUrl={user.profilePhoto?.secureUrl}
              />
            )}
          </View>
          <View style={styles.content}>
            <Text style={styles.title}>{user ? `Welcome, ${user.fullName}` : 'Your account'}</Text>
            <Text style={styles.subtitle}>
              {user?.email ?? user?.phone ?? 'Your profile is not available right now.'}
            </Text>
            {error && <Text style={styles.error}>{error}</Text>}
            <Text style={styles.sectionTitle}>Your modules</Text>
            {availableModules.length > 0 ? (
              <View style={styles.moduleList}>
                {availableModules.map((module) => (
                  <Pressable
                    accessibilityRole="button"
                    key={module.id}
                    onPress={() =>
                      router.push({
                        pathname: '/admin/modules/[module]',
                        params: { module: module.id },
                      })
                    }
                    style={({ pressed }) => [styles.moduleCard, pressed && styles.pressedButton]}>
                    <View style={styles.moduleIcon}>
                      <MaterialDesignIcons color="#123C91" name={module.icon} size={22} />
                    </View>
                    <View style={styles.moduleCopy}>
                      <Text style={styles.moduleTitle}>{module.title}</Text>
                      <Text style={styles.moduleDescription}>{module.description}</Text>
                    </View>
                    <MaterialDesignIcons color="#68758A" name="chevron-right" size={22} />
                  </Pressable>
                ))}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <MaterialDesignIcons color="#68758A" name="lock-outline" size={26} />
                <Text style={styles.emptyTitle}>No modules assigned yet</Text>
                <Text style={styles.emptyDescription}>
                  Ask an administrator to grant module access for your role.
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F8FC',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 20,
  },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuButton: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingTop: 24,
  },
  eyebrow: {
    color: '#123C91',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
  },
  productionLogo: { width: 96, height: 44 },
  title: {
    marginTop: 16,
    color: '#17243A',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    color: '#68758A',
    fontSize: 16,
    textAlign: 'center',
  },
  sectionTitle: {
    marginTop: 30,
    marginBottom: 13,
    color: '#17243A',
    fontSize: 18,
    fontWeight: '700',
  },
  moduleList: {
    gap: 10,
  },
  moduleCard: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4EAF2',
    backgroundColor: '#FFFFFF',
  },
  moduleIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#EAF0FC',
  },
  moduleCopy: {
    flex: 1,
    gap: 4,
  },
  moduleTitle: {
    color: '#17243A',
    fontSize: 14,
    fontWeight: '700',
  },
  moduleDescription: {
    color: '#68758A',
    fontSize: 12,
    lineHeight: 17,
  },
  emptyState: {
    alignItems: 'center',
    gap: 8,
    padding: 24,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: {
    color: '#17243A',
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDescription: {
    color: '#68758A',
    fontSize: 13,
    textAlign: 'center',
  },
  error: {
    marginTop: 18,
    color: '#B42318',
    textAlign: 'center',
  },
  pressedButton: {
    opacity: 0.8,
  },
});
