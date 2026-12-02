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
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestPasswordReset } from '@/lib/auth-api';

import { AuthEntrance } from './auth-entrance';
import { AuthTextField } from './auth-text-field';
import { CocoaDropletPattern } from './cocoa-droplet-pattern';

const logo = require('../../../assets/images/GOCOFA.png');

export function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter the email address registered to your account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const message = await requestPasswordReset(trimmedEmail);
      setSentMessage(message);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to request a password reset. Please try again.',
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
                <Text style={styles.title}>Forgot your password?</Text>
                <Text style={styles.subtitle}>
                  Enter the email address registered to your account. We will send you a secure
                  link to choose a new password.
                </Text>
              </View>
            </AuthEntrance>

            <AuthEntrance delay={100}>
              {sentMessage ? (
                <View style={styles.successPanel}>
                  <Text accessibilityLiveRegion="polite" style={styles.successText}>
                    {sentMessage}
                  </Text>
                  <Text style={styles.successHint}>
                    Check your inbox and spam folder. The link expires in 30 minutes.
                  </Text>
                </View>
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
                      styles.submitButton,
                      (pressed || isSubmitting) && styles.pressedButton,
                    ]}>
                    <Text style={styles.submitLabel}>
                      {isSubmitting ? 'Sending...' : 'Send reset link'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </AuthEntrance>

            <AuthEntrance delay={180}>
              <View style={styles.footer}>
                <Text style={styles.footerText}>Remembered your password?</Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    if (router.canGoBack()) {
                      router.back();
                    } else {
                      router.replace('/');
                    }
                  }}>
                  <Text style={styles.footerLink}>Back to log in</Text>
                </Pressable>
              </View>
            </AuthEntrance>

            <AuthEntrance delay={220}>
              <Link asChild href="/signup">
                <Pressable accessibilityRole="link" style={styles.secondaryLink}>
                  <Text style={styles.secondaryLinkText}>Create an account</Text>
                </Pressable>
              </Link>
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
    gap: 10,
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
  successHint: {
    color: '#3E5D4E',
    fontSize: 14,
    lineHeight: 20,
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
  secondaryLink: {
    alignSelf: 'center',
    paddingVertical: 15,
  },
  secondaryLinkText: {
    color: '#087443',
    fontSize: 14,
    fontWeight: '700',
  },
});
