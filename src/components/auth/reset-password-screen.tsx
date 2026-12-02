import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/app-text';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { resetPassword } from '@/lib/auth-api';

import { AuthEntrance } from './auth-entrance';
import { AuthTextField } from './auth-text-field';
import { CocoaDropletPattern } from './cocoa-droplet-pattern';

const logo = require('../../../assets/images/GOCOFA.png');

export function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);

    if (!token) {
      setError('This password reset link is invalid or has expired.');
      return;
    }
    if (password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Check both fields and try again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const message = await resetPassword(token, password);
      setSuccessMessage(message);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to reset your password. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <CocoaDropletPattern />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.content}>
            <AuthEntrance>
              <Image accessibilityLabel="Gocofa" resizeMode="contain" source={logo} style={styles.logo} />

              <View style={styles.heading}>
                <Text style={styles.title}>Choose a new password</Text>
                <Text style={styles.subtitle}>
                  {token
                    ? 'Enter and confirm a new password for your Gocofa account.'
                    : 'This password reset link is missing its token. Request a new link to continue.'}
                </Text>
              </View>
            </AuthEntrance>

            <AuthEntrance delay={100}>
              {successMessage ? (
                <View style={styles.successPanel}>
                  <Text accessibilityLiveRegion="polite" style={styles.successText}>
                    {successMessage}
                  </Text>
                </View>
              ) : (
                <View style={styles.form}>
                  <AuthTextField
                    autoComplete="new-password"
                    label="New password"
                    onChangeText={setPassword}
                    placeholder="At least 8 characters"
                    secureTextEntry
                    value={password}
                  />

                  <AuthTextField
                    autoComplete="new-password"
                    label="Confirm new password"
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
                    disabled={isSubmitting || !token}
                    onPress={handleSubmit}
                    style={({ pressed }) => [
                      styles.submitButton,
                      (!token || pressed || isSubmitting) && styles.pressedButton,
                    ]}>
                    <Text style={styles.submitLabel}>
                      {isSubmitting ? 'Resetting...' : 'Reset password'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </AuthEntrance>

            <AuthEntrance delay={180}>
              <View style={styles.footer}>
                {successMessage ? (
                  <Pressable accessibilityRole="link" onPress={() => router.replace('/')}>
                    <Text style={styles.footerLink}>Go to log in</Text>
                  </Pressable>
                ) : (
                  <>
                    <Text style={styles.footerText}>Need a new link?</Text>
                    <Link asChild href="/forgot-password">
                      <Pressable accessibilityRole="link">
                        <Text style={styles.footerLink}>Request another</Text>
                      </Pressable>
                    </Link>
                  </>
                )}
              </View>
            </AuthEntrance>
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
  logo: {
    width: 210,
    height: 105,
    alignSelf: 'center',
    marginBottom: 16,
  },
  heading: {
    gap: 8,
    marginBottom: 28,
  },
  title: {
    color: '#17243A',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: '#68758A',
    fontSize: 15,
    lineHeight: 22,
  },
  form: {
    gap: 20,
  },
  successPanel: {
    padding: 18,
    borderWidth: 1,
    borderColor: '#BDE3CD',
    borderRadius: 14,
    backgroundColor: '#E8F5EE',
  },
  successText: {
    color: '#087443',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
  },
  submitButton: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    borderRadius: 15,
    backgroundColor: '#123C91',
  },
  pressedButton: {
    opacity: 0.82,
  },
  submitLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  error: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 26,
  },
  footerText: {
    color: '#68758A',
    fontSize: 14,
  },
  footerLink: {
    color: '#123C91',
    fontSize: 14,
    fontWeight: '700',
  },
});
