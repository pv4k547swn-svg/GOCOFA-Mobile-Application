import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthTextField } from '@/components/auth/auth-text-field';
import { resetPassword } from '@/lib/auth-api';

export default function ResetPasswordScreen() {
  const { token: tokenParam } = useLocalSearchParams<{ token?: string | string[] }>();
  const token = Array.isArray(tokenParam) ? tokenParam[0] : tokenParam;
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);
    if (!token) {
      setError('This password reset link is invalid or expired.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Check both fields and try again.');
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPassword(token, password);
      setComplete(true);
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : 'Unable to reset your password. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.content}>
            <Text style={styles.title}>Reset password</Text>
            <Text style={styles.subtitle}>
              Choose a new password with at least 8 characters.
            </Text>

            {complete ? (
              <Text accessibilityLiveRegion="polite" style={styles.success}>
                Your password has been reset. You can now log in.
              </Text>
            ) : (
              <View style={styles.form}>
                <AuthTextField
                  autoComplete="new-password"
                  label="New password"
                  onChangeText={setPassword}
                  placeholder="Enter a new password"
                  secureTextEntry
                  value={password}
                />
                <AuthTextField
                  autoComplete="new-password"
                  label="Confirm password"
                  onChangeText={setConfirmPassword}
                  placeholder="Re-enter your new password"
                  secureTextEntry
                  value={confirmPassword}
                />
                {error && (
                  <Text accessibilityLiveRegion="polite" style={styles.error}>
                    {error}
                  </Text>
                )}
                <Pressable
                  disabled={isSubmitting}
                  onPress={handleSubmit}
                  style={({ pressed }) => [
                    styles.button,
                    (pressed || isSubmitting) && styles.pressedButton,
                  ]}>
                  <Text style={styles.buttonLabel}>
                    {isSubmitting ? 'Please wait...' : 'Reset password'}
                  </Text>
                </Pressable>
              </View>
            )}

            <Link asChild href="/">
              <Pressable accessibilityRole="link" style={styles.backLink}>
                <Text style={styles.linkLabel}>Back to log in</Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F6F8FC',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  content: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  title: {
    color: '#17243A',
    fontSize: 28,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 10,
    marginBottom: 28,
    color: '#68758A',
    fontSize: 15,
    lineHeight: 22,
  },
  form: {
    gap: 20,
  },
  button: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#123C91',
  },
  pressedButton: {
    opacity: 0.82,
  },
  buttonLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  error: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
  },
  success: {
    color: '#216E42',
    fontSize: 15,
    lineHeight: 22,
  },
  backLink: {
    alignSelf: 'center',
    marginTop: 26,
    paddingVertical: 10,
  },
  linkLabel: {
    color: '#123C91',
    fontSize: 14,
    fontWeight: '700',
  },
});
