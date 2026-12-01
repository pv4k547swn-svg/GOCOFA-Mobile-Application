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
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthTextField } from '@/components/auth/auth-text-field';
import { requestPasswordReset } from '@/lib/auth-api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to request a password reset. Please try again.',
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
            <Text style={styles.title}>Forgot password?</Text>
            <Text style={styles.subtitle}>
              Enter the email address associated with your account. If it matches, we’ll send you
              a reset link. Phone-only accounts without an email must contact support.
            </Text>

            {sent ? (
              <Text accessibilityLiveRegion="polite" style={styles.success}>
                If an account uses that email, a password reset link has been sent.
              </Text>
            ) : (
              <View style={styles.form}>
                <AuthTextField
                  autoComplete="email"
                  keyboardType="email-address"
                  label="Email address"
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  value={email}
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
                    {isSubmitting ? 'Please wait...' : 'Send reset link'}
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
