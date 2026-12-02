import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

import type { AdminDirectoryRole, AdminDirectoryUser } from '@/lib/admin-api';

const colors = {
  blue: '#123C91',
  dark: '#17243A',
  muted: '#68758A',
  border: '#E4EAF2',
  background: '#F6F8FC',
  white: '#FFFFFF',
  red: '#B42318',
};

const roles: Array<{ value: AdminDirectoryRole; label: string }> = [
  { value: 'user', label: 'User' },
  { value: 'agent', label: 'Buying agent' },
  { value: 'field_officer', label: 'Field officer' },
];

type AdminUserCreationFormProps = {
  visible: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: AdminDirectoryRole;
  }) => Promise<AdminDirectoryUser>;
};

export function AdminUserCreationForm({
  visible,
  isSubmitting,
  onClose,
  onCreate,
}: AdminUserCreationFormProps) {
  const [fullName, setFullName] = useState('');
  const [contactMethod, setContactMethod] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminDirectoryRole>('user');
  const [error, setError] = useState<string | null>(null);

  const closeForm = () => {
    if (isSubmitting) return;
    setError(null);
    onClose();
  };

  const submit = async () => {
    setError(null);
    try {
      const createdUser = await onCreate({
        fullName,
        ...(contactMethod === 'email' ? { email } : { phone }),
        password,
        role,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('user');
      setContactMethod('email');
      onClose();
      return createdUser;
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Unable to create this user.');
    }
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={closeForm}
      presentationStyle="fullScreen"
      visible={visible}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.headingIcon}>
              <MaterialDesignIcons color={colors.blue} name="account-plus-outline" size={24} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close create user form"
              disabled={isSubmitting}
              onPress={closeForm}
              style={styles.closeButton}>
              <MaterialDesignIcons color={colors.muted} name="close" size={25} />
            </Pressable>
          </View>

          <Text style={styles.title}>Create a user</Text>
          <Text style={styles.subtitle}>
            Add an account and assign it to a role. Admin access can only be granted separately.
          </Text>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Full name</Text>
              <TextInput
                autoCapitalize="words"
                autoComplete="name"
                onChangeText={setFullName}
                placeholder="Enter full name"
                placeholderTextColor={colors.muted}
                returnKeyType="next"
                style={styles.input}
                value={fullName}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Sign-in contact</Text>
              <View style={styles.contactTabs}>
                {(['email', 'phone'] as const).map((method) => {
                  const selected = contactMethod === method;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={method}
                      onPress={() => setContactMethod(method)}
                      style={[styles.contactTab, selected && styles.contactTabSelected]}>
                      <Text
                        style={[
                          styles.contactTabLabel,
                          selected && styles.contactTabLabelSelected,
                        ]}>
                        {method === 'email' ? 'Email' : 'Phone'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                accessibilityLabel={contactMethod === 'email' ? 'Email address' : 'Phone number'}
                autoCapitalize="none"
                autoComplete={contactMethod === 'email' ? 'email' : 'tel'}
                keyboardType={contactMethod === 'email' ? 'email-address' : 'phone-pad'}
                onChangeText={contactMethod === 'email' ? setEmail : setPhone}
                placeholder={contactMethod === 'email' ? 'name@example.com' : '+232XXXXXXXX'}
                placeholderTextColor={colors.muted}
                returnKeyType="next"
                style={styles.input}
                value={contactMethod === 'email' ? email : phone}
              />
              {contactMethod === 'phone' && (
                <Text style={styles.helperText}>Include +232 followed by the 8-digit number.</Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Temporary password</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="new-password"
                onChangeText={setPassword}
                placeholder="At least 8 characters"
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                secureTextEntry
                style={styles.input}
                value={password}
              />
              <Text style={styles.helperText}>
                Share this password securely; the user can sign in with their contact and password.
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Assign role</Text>
              <View style={styles.roleOptions}>
                {roles.map((item) => {
                  const selected = role === item.value;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={item.value}
                      onPress={() => setRole(item.value)}
                      style={[styles.roleOption, selected && styles.roleOptionSelected]}>
                      <Text
                        style={[
                          styles.roleOptionLabel,
                          selected && styles.roleOptionLabelSelected,
                        ]}>
                        {item.label}
                      </Text>
                      {selected && (
                        <MaterialDesignIcons color={colors.blue} name="check-circle" size={18} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {error && (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          )}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={closeForm}
              style={styles.cancelButton}>
              <Text style={styles.cancelLabel}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => void submit()}
              style={[styles.createButton, isSubmitting && styles.buttonDisabled]}>
              <Text style={styles.createLabel}>
                {isSubmitting ? 'Creating…' : 'Create user'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 44,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headingIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: '#EAF0FC',
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 20,
    color: colors.dark,
    fontSize: 26,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 7,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  form: {
    gap: 20,
    marginTop: 26,
  },
  field: {
    gap: 9,
  },
  fieldLabel: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    color: colors.dark,
    fontSize: 15,
  },
  contactTabs: {
    flexDirection: 'row',
    gap: 8,
  },
  contactTab: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: 10,
    backgroundColor: '#E9EDF5',
  },
  contactTabSelected: {
    backgroundColor: colors.blue,
  },
  contactTabLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  contactTabLabelSelected: {
    color: colors.white,
  },
  helperText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  roleOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  roleOption: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  roleOptionSelected: {
    borderColor: colors.blue,
    backgroundColor: '#F1F5FD',
  },
  roleOptionLabel: {
    color: colors.dark,
    fontSize: 12,
    fontWeight: '600',
  },
  roleOptionLabelSelected: {
    color: colors.blue,
  },
  error: {
    marginTop: 18,
    color: colors.red,
    fontSize: 13,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 28,
    paddingBottom: 22,
  },
  cancelButton: {
    minHeight: 50,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#E9EDF5',
  },
  cancelLabel: {
    color: colors.dark,
    fontSize: 14,
    fontWeight: '700',
  },
  createButton: {
    minHeight: 50,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: colors.blue,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  createLabel: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
