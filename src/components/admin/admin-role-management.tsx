import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { AdminPermission, AdminPermissionAction, AdminRole } from '@/lib/admin-api';
import { adminModules, getAdminModulePermissionResource } from '@/lib/admin-modules';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  background: '#F6F8FC',
  white: '#FFFFFF',
  green: '#18794E',
  red: '#B42318',
};

const actions: AdminPermissionAction[] = ['create', 'read', 'update', 'delete'];

type AdminRoleManagementProps = {
  roles: AdminRole[];
  permissions: AdminPermission[];
  onSave: (roleName: string, permissionKeys: string[]) => Promise<string[]>;
};

export function AdminRoleManagement({
  roles,
  permissions,
  onSave,
}: AdminRoleManagementProps) {
  const [selectedRoleName, setSelectedRoleName] = useState('user');
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const selectedRole = roles.find((role) => role.name === selectedRoleName) ?? roles[0];
  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, AdminPermission[]>();
    for (const permission of permissions) {
      const current = groups.get(permission.resource) ?? [];
      groups.set(permission.resource, [...current, permission]);
    }
    return [...groups.entries()].sort(([first], [second]) => first.localeCompare(second));
  }, [permissions]);

  useEffect(() => {
    if (selectedRole) {
      setSelectedRoleName(selectedRole.name);
      setDraftPermissions(selectedRole.permissions);
    }
  }, [selectedRole]);

  const isAdminRole = selectedRole?.name === 'admin';
  const originalPermissions = selectedRole?.permissions ?? [];
  const hasChanges =
    draftPermissions.length !== originalPermissions.length ||
    draftPermissions.some((permission) => !originalPermissions.includes(permission));

  const togglePermission = (permissionKey: string) => {
    setDraftPermissions((current) =>
      current.includes(permissionKey)
        ? current.filter((permission) => permission !== permissionKey)
        : [...current, permissionKey],
    );
    setSaved(false);
    setError(null);
  };

  const savePermissions = async () => {
    if (!selectedRole || isAdminRole || !hasChanges) return;

    setIsSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updatedPermissions = await onSave(selectedRole.name, draftPermissions);
      setDraftPermissions(updatedPermissions);
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save role permissions.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.intro}>
        <Text style={styles.heading}>Roles & permissions</Text>
        <Text style={styles.description}>
          Control access to sidebar modules and choose which actions each role can perform.
        </Text>
      </View>

      <View style={styles.roleList}>
        {roles.map((role) => {
          const selected = role.name === selectedRole?.name;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              disabled={isSaving}
              key={role.id}
              onPress={() => {
                setSelectedRoleName(role.name);
                setSaved(false);
                setError(null);
              }}
              style={[styles.roleOption, selected && styles.roleOptionSelected]}>
              <Text style={[styles.roleName, selected && styles.roleNameSelected]}>
                {formatRoleName(role.name)}
              </Text>
              <Text style={styles.roleSummary}>
                {role.name === 'admin' ? 'Full access' : `${role.permissions.length} permissions`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {selectedRole ? (
        <View style={styles.permissionPanel}>
          <View style={styles.panelHeading}>
            <View>
              <Text style={styles.panelTitle}>{formatRoleName(selectedRole.name)}</Text>
              <Text style={styles.panelDescription}>{selectedRole.description}</Text>
            </View>
            <MaterialDesignIcons color={colors.blue} name="shield-account-outline" size={23} />
          </View>

          {isAdminRole && (
            <View style={styles.readOnlyNotice}>
              <MaterialDesignIcons color={colors.blue} name="information-outline" size={18} />
              <Text style={styles.readOnlyText}>
                The admin role always has full access and cannot be changed here.
              </Text>
            </View>
          )}

          <View style={styles.actionHeader}>
            {actions.map((action) => (
              <Text key={action} style={styles.actionHeaderLabel}>
                {action}
              </Text>
            ))}
          </View>

          {groupedPermissions.map(([resource, resourcePermissions]) => (
            <View key={resource} style={styles.permissionRow}>
              <Text style={styles.resourceName}>{formatResourceName(resource)}</Text>
              <View style={styles.permissionActions}>
                {actions.map((action) => {
                  const permission = resourcePermissions.find((item) => item.action === action);
                  if (!permission) {
                    return <View key={action} style={styles.permissionActionPlaceholder} />;
                  }

                  const checked = draftPermissions.includes(permission.key);
                  return (
                    <Pressable
                      accessibilityLabel={`${checked ? 'Remove' : 'Grant'} ${action} permission for ${formatResourceName(resource)}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked, disabled: isAdminRole || isSaving }}
                      disabled={isAdminRole || isSaving}
                      key={permission.id}
                      onPress={() => togglePermission(permission.key)}
                      style={[
                        styles.permissionAction,
                        checked && styles.permissionActionChecked,
                        isAdminRole && styles.permissionActionDisabled,
                      ]}>
                      {checked && (
                        <MaterialDesignIcons color={colors.white} name="check" size={13} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          {error && (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {error}
            </Text>
          )}
          {saved && (
            <Text accessibilityLiveRegion="polite" style={styles.savedText}>
              Permissions saved.
            </Text>
          )}

          {!isAdminRole && (
            <Pressable
              accessibilityRole="button"
              disabled={!hasChanges || isSaving}
              onPress={() => void savePermissions()}
              style={[
                styles.saveButton,
                (!hasChanges || isSaving) && styles.saveButtonDisabled,
              ]}>
              <MaterialDesignIcons
                color={colors.white}
                name={isSaving ? 'loading' : 'content-save-outline'}
                size={18}
              />
              <Text style={styles.saveButtonLabel}>
                {isSaving ? 'Saving…' : 'Save permissions'}
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No roles available</Text>
          <Text style={styles.emptyDescription}>Refresh the screen and try again.</Text>
        </View>
      )}
    </View>
  );
}

function formatRoleName(role: string) {
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatResourceName(resource: string) {
  const module = adminModules.find(
    (item) => getAdminModulePermissionResource(item.id) === resource,
  );
  if (module) return module.title;

  const labels: Record<string, string> = {
    agents: 'Buying agents',
    field_officers: 'Field officers',
    users: 'Users',
  };
  return labels[resource] ?? formatRoleName(resource);
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    marginBottom: 22,
  },
  intro: {
    gap: 6,
  },
  heading: {
    color: colors.dark,
    fontSize: 20,
    fontWeight: '700',
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  roleList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  roleOption: {
    minWidth: '47%',
    flexGrow: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  roleOptionSelected: {
    borderColor: colors.blue,
    backgroundColor: '#EAF0FC',
  },
  roleName: {
    color: colors.dark,
    fontSize: 13,
    fontWeight: '700',
  },
  roleNameSelected: {
    color: colors.blue,
  },
  roleSummary: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 11,
  },
  permissionPanel: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  panelHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  panelTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  panelDescription: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
  },
  readOnlyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#EAF0FC',
  },
  readOnlyText: {
    flex: 1,
    color: colors.blue,
    fontSize: 12,
    lineHeight: 17,
  },
  actionHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginBottom: 6,
    paddingRight: 1,
  },
  actionHeaderLabel: {
    width: 36,
    color: colors.muted,
    fontSize: 9,
    fontWeight: '700',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  permissionRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  resourceName: {
    flex: 1,
    color: colors.dark,
    fontSize: 13,
    fontWeight: '600',
  },
  permissionActions: {
    flexDirection: 'row',
    gap: 8,
  },
  permissionAction: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  permissionActionChecked: {
    borderColor: colors.blue,
    backgroundColor: colors.blue,
  },
  permissionActionDisabled: {
    opacity: 0.8,
  },
  permissionActionPlaceholder: {
    width: 36,
    height: 36,
  },
  errorText: {
    marginTop: 14,
    color: colors.red,
    fontSize: 13,
  },
  savedText: {
    marginTop: 14,
    color: colors.green,
    fontSize: 13,
    fontWeight: '600',
  },
  saveButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveButtonLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  emptyTitle: {
    color: colors.dark,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyDescription: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 13,
  },
});
