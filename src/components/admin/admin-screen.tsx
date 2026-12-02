import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { CocoaPatternBackground } from '@/components/cocoa-pattern-background';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthApiError, getCurrentUser } from '@/lib/auth-api';
import type { AuthUser } from '@/lib/auth-api';
import { clearAuthSession, getAuthSession } from '@/lib/auth-session';
import {
  getAdminAnalytics,
  createAdminUser,
  getAdminDirectory,
  getAdminPermissions,
  getAdminRoles,
  getAdminUsers,
  updateAdminUserRole,
  updateAdminRolePermissions,
} from '@/lib/admin-api';
import type {
  AdminAnalytics,
  AdminDirectoryRole,
  AdminDirectoryUser,
  AdminPermission,
  AdminRole,
} from '@/lib/admin-api';
import {
  adminModules,
  getAdminModule,
  getAdminModulePermissionResource,
  getAdminModuleReadPermissionKey,
  isOperationalAnalyticsModuleId,
} from '@/lib/admin-modules';
import type { AdminModuleId } from '@/lib/admin-modules';
import { AdminAnalyticsPanel } from '@/components/admin/admin-analytics';
import { AdminRoleManagement } from '@/components/admin/admin-role-management';
import { AdminSidebar } from '@/components/admin/admin-sidebar';
import { AccountIdentity } from '@/components/account-identity';
import { AdminUserRoleEditor } from '@/components/admin/admin-user-role-editor';
import { AdminUserCreationForm } from '@/components/admin/admin-user-creation-form';
import { FarmerManagementScreen } from '@/components/admin/farmer-management-screen';
import { FarmMappingScreen } from '@/components/admin/farm-mapping-screen';
import { CocoaPurchasingScreen } from '@/components/admin/cocoa-purchasing-screen';
import { InventoryManagementScreen } from '@/components/admin/inventory-management-screen';
import { ModuleAnalyticsPanel } from '@/components/admin/module-analytics-panel';
import { ProductManagementScreen } from '@/components/admin/product-management-screen';
import { OrderManagementScreen } from '@/components/admin/order-management-screen';
import { CustomerManagementScreen } from '@/components/admin/customer-management-screen';
import { ReportAnalyticsScreen } from '@/components/admin/report-analytics-screen';
import { NotificationAuditScreen } from '@/components/admin/notification-audit-screen';
import { MarketplaceScreen } from '@/components/marketplace/marketplace-screen';
import { LoanManagementScreen } from '@/components/admin/loan-management-screen';

type AdminView = 'dashboard' | AdminDirectoryRole | 'module';

const directoryConfig: Record<
  AdminDirectoryRole,
  { title: string; description: string }
> = {
  user: {
    title: 'User Management and Roles',
    description: 'Browse user accounts and manage role permissions.',
  },
  agent: {
    title: 'Buying Agent Management',
    description: 'Browse registered buying agents.',
  },
  field_officer: {
    title: 'Field Officer Management',
    description: 'Browse registered field officers.',
  },
};

function roleLabel(role: AdminDirectoryRole) {
  return role === 'field_officer' ? 'Field officer' : role === 'agent' ? 'Agent' : 'User';
}

export function AdminScreen({
  view,
  moduleId,
}: {
  view: AdminView;
  moduleId?: AdminModuleId;
}) {
  const router = useRouter();
  const [adminName, setAdminName] = useState('');
  const [adminProfile, setAdminProfile] = useState<AuthUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [isAdministrator, setIsAdministrator] = useState(false);
  const [rolePermissions, setRolePermissions] = useState<string[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<AdminDirectoryUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [editingUser, setEditingUser] = useState<AdminDirectoryUser | null>(null);
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [search, setSearch] = useState('');
  const [userManagementTab, setUserManagementTab] = useState<'users' | 'roles'>('users');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);

  const loadScreen = useCallback(async (refresh = false, initial = false) => {
    if (refresh) {
      setIsRefreshing(true);
    } else if (!initial) {
      setIsLoading(true);
    }
    if (!initial) setError(null);

    try {
      const session = await getAuthSession();
      if (!session) {
        router.replace('/');
        return;
      }

      const profile = await getCurrentUser(session.token);
      if (profile.role === 'user') {
        router.replace('/marketplace');
        return;
      }
      const isAdmin = profile.role === 'admin';
      const module = view === 'module' ? getAdminModule(moduleId) : undefined;
      if (
        !isAdmin &&
        (
          !module ||
          module.id === 'customer-management' ||
          module.id === 'report-analytics' ||
          !profile.permissions.includes(getAdminModuleReadPermissionKey(module.id))
        )
      ) {
        router.replace('/home');
        return;
      }

      setIsAdministrator(isAdmin);
      setSessionToken(session.token);
      setRolePermissions(profile.permissions);
      setAdminName(profile.fullName);
      setAdminProfile(profile);
      if (isAdmin && view === 'dashboard') {
        setAnalytics(await getAdminAnalytics(session.token));
      } else if (isAdmin && view === 'user') {
        const [nextUsers, nextRoles, nextPermissions] = await Promise.all([
          getAdminUsers(session.token),
          getAdminRoles(session.token),
          getAdminPermissions(session.token),
        ]);
        setUsers(nextUsers);
        setRoles(nextRoles);
        setPermissions(nextPermissions);
      } else if (
        isAdmin &&
        view !== 'dashboard' &&
        view !== 'module'
      ) {
        setUsers(await getAdminDirectory(session.token, view));
      }
    } catch (loadError) {
      if (loadError instanceof AuthApiError && loadError.status === 401) {
        try {
          await clearAuthSession();
          router.replace('/');
        } catch (clearError) {
          setError(
            clearError instanceof Error
              ? clearError.message
              : 'Unable to clear the expired session.',
          );
        }
      } else {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load this screen.');
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [moduleId, router, view]);

  useEffect(() => {
    void Promise.resolve().then(() => loadScreen(false, true));
  }, [loadScreen]);

  const visibleUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) =>
      [user.fullName, user.email, user.phone].some((value) =>
        value?.toLowerCase().includes(query),
      ),
    );
  }, [search, users]);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setError(null);
    try {
      await clearAuthSession();
      router.replace('/');
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Unable to sign out.');
      setIsSigningOut(false);
    }
  };

  const handleSaveRolePermissions = async (roleName: string, permissionKeys: string[]) => {
    const session = await getAuthSession();
    if (!session) {
      router.replace('/');
      throw new Error('Your session has expired. Sign in again to continue.');
    }

    try {
      const savedPermissions = await updateAdminRolePermissions(
        session.token,
        roleName,
        permissionKeys,
      );
      setRoles((currentRoles) =>
        currentRoles.map((role) =>
          role.name === roleName ? { ...role, permissions: savedPermissions } : role,
        ),
      );
      return savedPermissions;
    } catch (saveError) {
      if (saveError instanceof AuthApiError && saveError.status === 401) {
        try {
          await clearAuthSession();
          router.replace('/');
        } catch (clearError) {
          throw new Error(
            clearError instanceof Error
              ? clearError.message
              : 'Unable to clear the expired session.',
          );
        }
      }
      throw saveError;
    }
  };

  const handleUpdateUserRole = async (userId: string, role: AdminDirectoryRole) => {
    const session = await getAuthSession();
    if (!session) {
      router.replace('/');
      throw new Error('Your session has expired. Sign in again to continue.');
    }

    try {
      const updatedUser = await updateAdminUserRole(session.token, userId, role);
      setUsers((currentUsers) =>
        currentUsers.map((user) => (user.id === updatedUser.id ? updatedUser : user)),
      );
    } catch (updateError) {
      if (updateError instanceof AuthApiError && updateError.status === 401) {
        try {
          await clearAuthSession();
          router.replace('/');
        } catch (clearError) {
          throw new Error(
            clearError instanceof Error
              ? clearError.message
              : 'Unable to clear the expired session.',
          );
        }
      }
      throw updateError;
    }
  };

  const handleCreateUser = async (input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: AdminDirectoryRole;
  }) => {
    const session = await getAuthSession();
    if (!session) {
      router.replace('/');
      throw new Error('Your session has expired. Sign in again to continue.');
    }

    setIsCreatingUser(true);
    try {
      const createdUser = await createAdminUser(session.token, input);
      setUsers((currentUsers) => [createdUser, ...currentUsers]);
      return createdUser;
    } catch (createError) {
      if (createError instanceof AuthApiError && createError.status === 401) {
        await clearAuthSession();
        router.replace('/');
      }
      throw createError;
    } finally {
      setIsCreatingUser(false);
    }
  };

  const directoryRole =
    view !== 'dashboard' && view !== 'module' ? view : null;
  const selectedModule = view === 'module' ? getAdminModule(moduleId) : undefined;
  const pageTitle = directoryRole
    ? directoryConfig[directoryRole].title
    : view === 'module'
      ? selectedModule?.title ?? 'Module not found'
      : `Welcome, ${adminName}`;
  const pageDescription = directoryRole
    ? directoryConfig[directoryRole].description
    : view === 'module'
      ? selectedModule?.description ?? 'This module could not be found.'
      : 'Manage the people and roles across your Gocofa workspace.';

  const openModule = (module: (typeof adminModules)[number]) => {
    if (module.target.kind === 'directory') {
      router.push(module.target.route);
      return;
    }
    router.push({ pathname: '/admin/modules/[module]', params: { module: module.id } });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <CocoaPatternBackground tone="light" variant="dashboard" />
      <AdminSidebar
        dashboardRoute={isAdministrator ? '/admin' : '/home'}
        isAdmin={isAdministrator}
        isSigningOut={isSigningOut}
        moduleId={moduleId}
        onClose={() => setIsNavigationOpen(false)}
        onSignOut={handleSignOut}
        permissions={rolePermissions}
        view={view}
        visible={isNavigationOpen}
      />
      <AdminUserRoleEditor
        onClose={() => setEditingUser(null)}
        onSave={handleUpdateUserRole}
        user={editingUser}
      />
      <AdminUserCreationForm
        isSubmitting={isCreatingUser}
        onClose={() => setIsCreateUserOpen(false)}
        onCreate={handleCreateUser}
        visible={isCreateUserOpen}
      />
      <View style={styles.headerContainer}>
        <View style={styles.topBar}>
          <View style={styles.leftNavigation}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isNavigationOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              accessibilityState={{ expanded: isNavigationOpen }}
              onPress={() => setIsNavigationOpen((isOpen) => !isOpen)}
              style={styles.menuButton}>
              <MaterialDesignIcons color={colors.blue} name="menu" size={25} />
            </Pressable>
            <Image
              accessibilityLabel="Gocofa"
              resizeMode="contain"
              source={logo}
              style={styles.brandLogo}
            />
          </View>
          {adminProfile && (
            <AccountIdentity
              fullName={adminProfile.fullName}
              photoUrl={adminProfile.profilePhoto?.secureUrl}
            />
          )}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            onRefresh={() => void loadScreen(true)}
            refreshing={isRefreshing}
            tintColor={colors.blue}
          />
        }>
        <View style={styles.content}>
          {isLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.blue} size="large" />
            </View>
          ) : (
            <>
              <View style={styles.heading}>
                <Text style={styles.eyebrow}>ADMINISTRATION</Text>
                <Text style={styles.title}>{pageTitle}</Text>
                <Text style={styles.subtitle}>{pageDescription}</Text>
              </View>

              {error && (
                <View accessibilityLiveRegion="polite" style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                  <Pressable onPress={() => void loadScreen()}>
                    <Text style={styles.retryLabel}>Try again</Text>
                  </Pressable>
                </View>
              )}

              {!error && directoryRole === 'user' && (
                <View style={styles.managementTabs}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: userManagementTab === 'users' }}
                    onPress={() => setUserManagementTab('users')}
                    style={[
                      styles.managementTab,
                      userManagementTab === 'users' && styles.managementTabSelected,
                    ]}>
                    <Text
                      style={[
                        styles.managementTabLabel,
                        userManagementTab === 'users' && styles.managementTabLabelSelected,
                      ]}>
                      Users
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: userManagementTab === 'roles' }}
                    onPress={() => setUserManagementTab('roles')}
                    style={[
                      styles.managementTab,
                      userManagementTab === 'roles' && styles.managementTabSelected,
                    ]}>
                    <Text
                      style={[
                        styles.managementTabLabel,
                        userManagementTab === 'roles' && styles.managementTabLabelSelected,
                      ]}>
                      Roles & permissions
                    </Text>
                  </Pressable>
                </View>
              )}

              {!error &&
              directoryRole &&
              (directoryRole !== 'user' || userManagementTab === 'users') ? (
                <View style={styles.directory}>
                  <View style={styles.directoryHeading}>
                    <View style={styles.directoryTitleGroup}>
                      <Text style={styles.sectionTitle}>
                        {directoryRole === 'user' ? 'Users' : 'Directory'}
                      </Text>
                      <Text style={styles.count}>{users.length}</Text>
                    </View>
                    {directoryRole === 'user' && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setIsCreateUserOpen(true)}
                        style={styles.createUserButton}>
                        <MaterialDesignIcons color={colors.white} name="account-plus-outline" size={18} />
                        <Text style={styles.createUserButtonLabel}>Add user</Text>
                      </Pressable>
                    )}
                  </View>
                  <TextInput
                    accessibilityLabel={`Search ${pageTitle.toLowerCase()}`}
                    autoCapitalize="none"
                    onChangeText={setSearch}
                    placeholder="Search by name or contact"
                    placeholderTextColor={colors.muted}
                    returnKeyType="search"
                    style={styles.searchInput}
                    value={search}
                  />
                  {visibleUsers.length === 0 ? (
                    <View style={styles.emptyState}>
                      <Text style={styles.emptyTitle}>
                        {users.length === 0
                          ? `No ${roleLabel(directoryRole).toLowerCase()} accounts yet`
                          : 'No matches'}
                      </Text>
                      <Text style={styles.emptyText}>
                        {users.length === 0
                          ? 'Accounts assigned this role will appear here.'
                          : 'Try a different name, email, or phone number.'}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.userList}>
                      {visibleUsers.map((user) => (
                        <View key={user.id} style={styles.userCard}>
                          <View style={styles.avatar}>
                            <MaterialDesignIcons
                              color={colors.blue}
                              name="account-circle"
                              size={24}
                            />
                          </View>
                          <View style={styles.userDetails}>
                            <Text numberOfLines={1} style={styles.userName}>
                              {user.fullName}
                            </Text>
                            <Text numberOfLines={1} style={styles.userContact}>
                              {user.email ?? user.phone}
                            </Text>
                            <Text numberOfLines={1} style={styles.userUpdatedAt}>
                              Updated {new Date(user.updatedAt).toLocaleDateString()}
                            </Text>
                          </View>
                          {directoryRole === 'user' ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Change ${user.fullName}'s role`}
                              onPress={() => setEditingUser(user)}
                              style={styles.roleBadgeButton}>
                              <Text style={styles.roleBadgeButtonLabel}>{roleLabel(user.role)}</Text>
                              <MaterialDesignIcons color={colors.blue} name="chevron-down" size={16} />
                            </Pressable>
                          ) : (
                            <Text style={styles.roleBadge}>{roleLabel(user.role)}</Text>
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ) : null}

              {!error && directoryRole === 'user' && userManagementTab === 'roles' && (
                <AdminRoleManagement
                  onSave={handleSaveRolePermissions}
                  permissions={permissions}
                  roles={roles}
                />
              )}

              {!error &&
                view === 'module' &&
                sessionToken &&
                isOperationalAnalyticsModuleId(moduleId) && (
                <ModuleAnalyticsPanel moduleId={moduleId} token={sessionToken} />
              )}

              {!error && view === 'module' && moduleId === 'farmer-management' && sessionToken && (
                <FarmerManagementScreen
                  canCreate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:create`,
                    )
                  }
                  canDelete={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:delete`,
                    )
                  }
                  canUpdate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:update`,
                    )
                  }
                  isAdmin={isAdministrator}
                  token={sessionToken}
                />
              )}

              {!error && view === 'module' && moduleId === 'farm-gps-mapping' && sessionToken && (
                <FarmMappingScreen
                  canCreate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farm-gps-mapping')}:create`,
                    )
                  }
                  canCreateFarmer={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:create`,
                    )
                  }
                  canDelete={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farm-gps-mapping')}:delete`,
                    )
                  }
                  canReadFarmers={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:read`,
                    )
                  }
                  canUpdate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farm-gps-mapping')}:update`,
                    )
                  }
                  isAdmin={isAdministrator}
                  token={sessionToken}
                />
              )}

              {!error && view === 'module' && moduleId === 'cocoa-purchasing' && sessionToken && (
                <CocoaPurchasingScreen
                  canCreate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('cocoa-purchasing')}:create`,
                    )
                  }
                  canCreateFarmer={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:create`,
                    )
                  }
                  canDelete={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('cocoa-purchasing')}:delete`,
                    )
                  }
                  canReadFarmers={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farmer-management')}:read`,
                    )
                  }
                  canReadFarms={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('farm-gps-mapping')}:read`,
                    )
                  }
                  canUpdate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('cocoa-purchasing')}:update`,
                    )
                  }
                  isAdmin={isAdministrator}
                  token={sessionToken}
                />
              )}

              {!error && view === 'module' && moduleId === 'inventory-management' && sessionToken && (
                <InventoryManagementScreen token={sessionToken} />
              )}

              {!error && view === 'module' && moduleId === 'order-management' && sessionToken && (
                <OrderManagementScreen
                  canReview={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('order-management')}:update`,
                    )
                  }
                  token={sessionToken}
                />
              )}

              {!error && view === 'module' && moduleId === 'loan-management' && sessionToken && (
                <LoanManagementScreen
                  canCreate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('loan-management')}:create`,
                    )
                  }
                  canDelete={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('loan-management')}:delete`,
                    )
                  }
                  canUpdate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('loan-management')}:update`,
                    )
                  }
                  token={sessionToken}
                />
              )}

              {!error &&
                view === 'module' &&
                moduleId === 'customer-management' &&
                sessionToken &&
                isAdministrator && <CustomerManagementScreen token={sessionToken} />}

              {!error &&
                view === 'module' &&
                moduleId === 'report-analytics' &&
                sessionToken &&
                isAdministrator && <ReportAnalyticsScreen token={sessionToken} />}

              {!error &&
                view === 'module' &&
                moduleId === 'notifications-audit-logs' &&
                sessionToken && (
                  <NotificationAuditScreen
                    isAdmin={isAdministrator}
                    token={sessionToken}
                  />
                )}

              {!error && view === 'module' && moduleId === 'product-management' && sessionToken && (
                <ProductManagementScreen
                  canCreate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('product-management')}:create`,
                    )
                  }
                  canReadInventory={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('inventory-management')}:read`,
                    )
                  }
                  canUpdate={
                    isAdministrator ||
                    rolePermissions.includes(
                      `${getAdminModulePermissionResource('product-management')}:update`,
                    )
                  }
                  isAdmin={isAdministrator}
                  token={sessionToken}
                />
              )}

              {!error && view === 'module' && moduleId === 'market-place' && (
                <MarketplaceScreen />
              )}

              {!error &&
                view === 'module' &&
                !selectedModule && (
                <View style={styles.modulePlaceholder}>
                  <View style={styles.placeholderIcon}>
                    <MaterialDesignIcons
                      color={colors.blue}
                      name="view-dashboard"
                      size={34}
                    />
                  </View>
                  <Text style={styles.placeholderTitle}>Module not found</Text>
                  <Text style={styles.placeholderDescription}>
                    Choose a module from the navigation menu.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.replace('/admin')}
                    style={styles.placeholderButton}>
                    <Text style={styles.placeholderButtonLabel}>Back to dashboard</Text>
                  </Pressable>
                </View>
              )}

              {!error && view === 'dashboard' && (
                <>
                  {analytics && <AdminAnalyticsPanel analytics={analytics} />}
                  <View style={styles.directoryCards}>
                    {adminModules.map((item) => {
                      return (
                        <Pressable
                          accessibilityRole="button"
                          key={item.id}
                          onPress={() => openModule(item)}
                          style={({ pressed }) => [styles.directoryCard, pressed && styles.pressed]}>
                          <View style={styles.cardIcon}>
                            <MaterialDesignIcons
                              color={colors.blue}
                              name={item.icon}
                              size={24}
                            />
                          </View>
                          <View style={styles.cardCopy}>
                            <Text style={styles.cardTitle}>{item.title}</Text>
                            <Text style={styles.cardDescription}>{item.description}</Text>
                          </View>
                          <Text style={styles.cardArrow}>›</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  background: '#F6F8FC',
  white: '#FFFFFF',
};

const logo = require('../../../assets/images/GOCOFA.png');

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  headerContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  content: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  topBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftNavigation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogo: { width: 60, height: 30 },
  menuButton: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    marginTop: 28,
    marginBottom: 24,
    gap: 7,
  },
  eyebrow: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  title: {
    color: colors.dark,
    fontSize: 29,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  loading: {
    minHeight: 320,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directoryCards: {
    gap: 12,
  },
  modulePlaceholder: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  placeholderIcon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#EAF0FC',
  },
  placeholderTitle: {
    marginTop: 18,
    color: colors.dark,
    fontSize: 18,
    fontWeight: '700',
  },
  placeholderDescription: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  placeholderButton: {
    minHeight: 46,
    justifyContent: 'center',
    marginTop: 22,
    paddingHorizontal: 18,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  placeholderButtonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  directoryCard: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.75,
  },
  cardIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#EAF0FC',
  },
  cardCopy: {
    flex: 1,
    marginLeft: 14,
    gap: 4,
  },
  cardTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  cardDescription: {
    color: colors.muted,
    fontSize: 13,
  },
  cardArrow: {
    color: colors.muted,
    fontSize: 28,
    marginLeft: 8,
  },
  directory: {
    gap: 14,
  },
  managementTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#E9EDF5',
  },
  managementTab: {
    minHeight: 40,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 11,
  },
  managementTabSelected: {
    backgroundColor: colors.white,
  },
  managementTabLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  managementTabLabelSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  directoryHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  directoryTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  createUserButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.blue,
  },
  createUserButtonLabel: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.dark,
    fontSize: 18,
    fontWeight: '700',
  },
  count: {
    color: colors.blue,
    fontSize: 14,
    fontWeight: '700',
  },
  searchInput: {
    minHeight: 50,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 15,
  },
  userList: {
    gap: 10,
  },
  userCard: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  avatar: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#EAF0FC',
  },
  userDetails: {
    flex: 1,
    marginHorizontal: 12,
    gap: 4,
  },
  userName: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  userContact: {
    color: colors.muted,
    fontSize: 12,
  },
  userUpdatedAt: {
    color: colors.muted,
    fontSize: 10,
  },
  roleBadge: {
    overflow: 'hidden',
    color: colors.blue,
    backgroundColor: '#EAF0FC',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    fontSize: 11,
    fontWeight: '700',
  },
  roleBadgeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EAF0FC',
  },
  roleBadgeButtonLabel: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    marginTop: 7,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  errorBox: {
    gap: 8,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#FEF3F2',
  },
  errorText: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
  },
  retryLabel: {
    color: colors.blue,
    fontSize: 14,
    fontWeight: '700',
  },
});
