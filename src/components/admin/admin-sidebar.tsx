import {
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import { AuthEntrance } from '@/components/auth/auth-entrance';
import { CocoaPatternBackground } from '@/components/cocoa-pattern-background';
import type { AdminDirectoryRole } from '@/lib/admin-api';
import { adminModules, getAdminModuleReadPermissionKey } from '@/lib/admin-modules';
import type { AdminModuleDefinition, AdminModuleId } from '@/lib/admin-modules';

type AdminView = 'dashboard' | AdminDirectoryRole | 'module';

type SidebarItem =
  | { kind: 'dashboard'; id: 'dashboard'; title: string; icon: 'view-dashboard' }
  | (AdminModuleDefinition & { kind: 'module' });

const sidebarItems: SidebarItem[] = [
  { kind: 'dashboard', id: 'dashboard', title: 'Dashboard', icon: 'view-dashboard' },
  ...adminModules.map((module) => ({ ...module, kind: 'module' as const })),
];

const sidebarItemsWithShortcuts: SidebarItem[] = sidebarItems.filter(
  (item) =>
    item.kind === 'dashboard' ||
    (item.id !== 'field-officer-management' && item.id !== 'buying-agent-management'),
);

const logo = require('../../../assets/images/GOCOFA.png');

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  background: '#F6F8FC',
  white: '#FFFFFF',
};

type AdminSidebarProps = {
  visible: boolean;
  view: AdminView;
  moduleId?: AdminModuleId;
  isSigningOut: boolean;
  isAdmin?: boolean;
  permissions?: string[];
  dashboardRoute?: '/admin' | '/home';
  onClose: () => void;
  onSignOut: () => void;
};

export function AdminSidebar({
  visible,
  view,
  moduleId,
  isSigningOut,
  isAdmin = true,
  permissions = [],
  dashboardRoute = '/admin',
  onClose,
  onSignOut,
}: AdminSidebarProps) {
  const router = useRouter();
  const visibleSidebarItems = isAdmin
    ? sidebarItemsWithShortcuts
    : sidebarItemsWithShortcuts.filter(
        (item) =>
          item.kind === 'dashboard' ||
          permissions.includes(getAdminModuleReadPermissionKey(item.id)),
      );

  const navigateTo = (item: SidebarItem) => {
    onClose();
    if (item.kind === 'dashboard') {
      router.replace(dashboardRoute);
    } else if (isAdmin && item.target.kind === 'directory') {
      router.replace(item.target.route);
    } else {
      router.push({ pathname: '/admin/modules/[module]', params: { module: item.id } });
    }
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      visible={visible}>
      <SafeAreaView style={styles.fullScreenMenu}>
        <CocoaPatternBackground tone="light" variant="dashboard" />
        <View style={styles.fullScreenMenuHeader}>
          <Image
            accessibilityLabel="Gocofa"
            resizeMode="contain"
            source={logo}
            style={styles.menuLogo}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close navigation menu"
            onPress={onClose}
            style={styles.closeMenuButton}>
            <MaterialDesignIcons color={colors.blue} name="close" size={28} />
          </Pressable>
        </View>
        <ScrollView
          alwaysBounceVertical
          canCancelContentTouches
          contentContainerStyle={styles.sidebarContent}
          directionalLockEnabled
          keyboardShouldPersistTaps="handled"
          scrollEnabled
          showsVerticalScrollIndicator
          style={styles.sidebarScroll}>
          {visible && (
            <AuthEntrance delay={30}>
              <View style={styles.menuDivider} />
            </AuthEntrance>
          )}
          {visible &&
            visibleSidebarItems.map((item, index) => {
              const isSelected =
                item.kind === 'dashboard'
                  ? view === 'dashboard'
                  : item.target.kind === 'directory'
                    ? view === item.target.role
                    : view === 'module' && moduleId === item.id;

              return (
                <View key={item.id}>
                  <AuthEntrance delay={60 + index * 25}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => navigateTo(item)}
                      style={[
                        styles.navigationItem,
                        isSelected && styles.navigationItemSelected,
                      ]}>
                      <MaterialDesignIcons
                        color={isSelected ? colors.blue : colors.muted}
                        name={item.icon}
                        size={22}
                      />
                      <Text
                        style={[
                          styles.navigationLabel,
                          isSelected && styles.navigationLabelSelected,
                        ]}>
                        {item.title}
                      </Text>
                    </Pressable>
                  </AuthEntrance>
                  {index < visibleSidebarItems.length - 1 && (
                    <View style={styles.moduleDivider} />
                  )}
                </View>
              );
            })}
          <Pressable
            accessibilityRole="button"
            disabled={isSigningOut}
            onPress={() => void onSignOut()}
            style={styles.menuSignOutButton}>
            <MaterialDesignIcons color={colors.white} name="logout" size={20} />
            <Text style={styles.menuSignOutLabel}>
              {isSigningOut ? 'Signing out…' : 'Sign out'}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreenMenu: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 20,
    backgroundColor: colors.background,
  },
  fullScreenMenuHeader: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuLogo: {
    width: 144,
    height: 72,
  },
  closeMenuButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuDivider: {
    height: 1,
    marginTop: 12,
    marginBottom: 20,
    backgroundColor: colors.border,
  },
  sidebarScroll: {
    flex: 1,
    minHeight: 0,
  },
  sidebarContent: {
    paddingBottom: 16,
  },
  navigationItem: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  navigationItemSelected: {
    backgroundColor: '#EAF0FC',
  },
  navigationLabel: {
    flex: 1,
    color: colors.dark,
    fontSize: 14,
    fontWeight: '600',
  },
  navigationLabelSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  moduleDivider: {
    height: 1,
    marginHorizontal: 10,
    marginVertical: 6,
    backgroundColor: colors.border,
  },
  menuSignOutButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: colors.blue,
  },
  menuSignOutLabel: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
