import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { AdminDirectoryRole, AdminDirectoryUser } from '@/lib/admin-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  white: '#FFFFFF',
  red: '#B42318',
};

const availableRoles: Array<{ value: AdminDirectoryRole; label: string }> = [
  { value: 'user', label: 'User' },
  { value: 'agent', label: 'Buying agent' },
  { value: 'field_officer', label: 'Field officer' },
];

type AdminUserRoleEditorProps = {
  user: AdminDirectoryUser | null;
  onClose: () => void;
  onSave: (userId: string, role: AdminDirectoryRole) => Promise<void>;
};

export function AdminUserRoleEditor({ user, onClose, onSave }: AdminUserRoleEditorProps) {
  const [draftRole, setDraftRole] = useState<AdminDirectoryRole>(user?.role ?? 'user');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftRole(user?.role ?? 'user');
    setError(null);
  }, [user?.id, user?.role]);

  const saveRole = async () => {
    if (!user || draftRole === user.role || isSaving) return;

    setIsSaving(true);
    setError(null);
    try {
      await onSave(user.id, draftRole);
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update this user role.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={user !== null}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close role editor"
          disabled={isSaving}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.dialog}>
          <View style={styles.heading}>
            <View style={styles.headingIcon}>
              <MaterialDesignIcons color={colors.blue} name="account-switch-outline" size={23} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close role editor"
              disabled={isSaving}
              onPress={onClose}
              style={styles.closeButton}>
              <MaterialDesignIcons color={colors.muted} name="close" size={23} />
            </Pressable>
          </View>
          <Text style={styles.title}>Change user role</Text>
          <Text style={styles.description}>
            Choose a role for {user?.fullName ?? 'this user'}. Admin accounts are managed separately.
          </Text>

          <View style={styles.roleOptions}>
            {availableRoles.map((role) => {
              const selected = draftRole === role.value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  disabled={isSaving}
                  key={role.value}
                  onPress={() => setDraftRole(role.value)}
                  style={[styles.roleOption, selected && styles.roleOptionSelected]}>
                  <Text style={[styles.roleOptionLabel, selected && styles.roleOptionLabelSelected]}>
                    {role.label}
                  </Text>
                  {selected && (
                    <MaterialDesignIcons color={colors.blue} name="check-circle" size={19} />
                  )}
                </Pressable>
              );
            })}
          </View>

          {error && <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text>}

          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              disabled={isSaving}
              onPress={onClose}
              style={styles.cancelButton}>
              <Text style={styles.cancelLabel}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!user || draftRole === user.role || isSaving}
              onPress={() => void saveRole()}
              style={[
                styles.saveButton,
                (!user || draftRole === user.role || isSaving) && styles.saveButtonDisabled,
              ]}>
              <Text style={styles.saveLabel}>{isSaving ? 'Saving…' : 'Save role'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
    backgroundColor: 'rgba(17, 27, 45, 0.48)',
  },
  dialog: {
    width: '100%',
    maxWidth: 430,
    padding: 20,
    borderRadius: 22,
    backgroundColor: colors.white,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headingIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#EAF0FC',
  },
  closeButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 16,
    color: colors.dark,
    fontSize: 20,
    fontWeight: '700',
  },
  description: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  roleOptions: {
    gap: 9,
    marginTop: 20,
  },
  roleOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  roleOptionSelected: {
    borderColor: colors.blue,
    backgroundColor: '#F1F5FD',
  },
  roleOptionLabel: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '600',
  },
  roleOptionLabelSelected: {
    color: colors.blue,
  },
  errorText: {
    marginTop: 12,
    color: colors.red,
    fontSize: 13,
    lineHeight: 18,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  cancelButton: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#F1F3F7',
  },
  cancelLabel: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  saveButton: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
