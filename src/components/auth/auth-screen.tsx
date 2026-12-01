import { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatSierraLeonePhone, signIn, signUp } from '@/lib/auth-api';
import { getAuthSession, saveAuthSession } from '@/lib/auth-session';

import { AuthEntrance } from './auth-entrance';
import { AuthMethodSwitch } from './auth-method-switch';
import type { AuthMethod } from './auth-method-switch';
import { AuthTextField } from './auth-text-field';

type AuthScreenProps = {
  mode: 'login' | 'signup';
};

const logo = require('../../../assets/images/GOCOFA.png');

export function AuthScreen({ mode }: AuthScreenProps) {
  const router = useRouter();
  const isSignup = mode === 'signup';
  const [method, setMethod] = useState<AuthMethod>('email');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void getAuthSession()
      .then((session) => {
        if (active && session) {
          router.replace('/home');
        }
      })
      .catch((sessionError: unknown) => {
        if (active) {
          setError(
            sessionError instanceof Error
              ? sessionError.message
              : 'Unable to read the saved sign-in session.',
          );
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const contact = method === 'email' ? email.trim() : phone.trim();

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError(null);

    if (isSignup && !name.trim()) {
      setError('Enter your name to create an account.');
      return;
    }

    if (method === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
      setError('Enter a valid email address.');
      return;
    }

    if (method === 'phone') {
      try {
        formatSierraLeonePhone(contact);
      } catch (phoneError) {
        setError(phoneError instanceof Error ? phoneError.message : 'Enter a valid phone number.');
        return;
      }
    }

    if (!password) {
      setError('Enter your password to continue.');
      return;
    }

    if (isSignup && password !== confirmPassword) {
      setError('Passwords do not match. Check both fields and try again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const credentials = { method, email, phone, password };
      const session = isSignup
        ? await signUp({ ...credentials, fullName: name })
        : await signIn(credentials);
      await saveAuthSession(session);
      router.replace('/home');
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to authenticate. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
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
                <Text style={styles.title}>
                  {isSignup ? 'Create your account' : 'Welcome back'}
                </Text>
                <Text style={styles.subtitle}>
                  {isSignup
                    ? 'Sign up with your email or phone number.'
                    : 'Log in with your email or phone number.'}
                </Text>
              </View>
            </AuthEntrance>

            <AuthEntrance delay={100}>
              <View style={styles.form}>
                <View style={styles.contactSection}>
                  <Text style={styles.sectionLabel}>Continue with</Text>
                  <AuthMethodSwitch method={method} onChange={setMethod} />
                </View>

                {isSignup && (
                  <AuthTextField
                    autoCapitalize="words"
                    autoComplete="name"
                    label="Full name"
                    onChangeText={setName}
                    placeholder="Your name"
                    value={name}
                  />
                )}

                <AuthEntrance key={method}>
                  {method === 'email' ? (
                    <AuthTextField
                      autoComplete="email"
                      keyboardType="email-address"
                      label="Email address"
                      onChangeText={setEmail}
                      placeholder="you@example.com"
                      value={email}
                    />
                  ) : (
                    <AuthTextField
                      autoComplete="tel"
                      keyboardType="phone-pad"
                      label="Phone number"
                      onChangeText={setPhone}
                      placeholder="76 123 456"
                      prefix="+232"
                      value={phone}
                    />
                  )}
                </AuthEntrance>

                <AuthTextField
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  label="Password"
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  secureTextEntry
                  value={password}
                />

                {isSignup && (
                  <AuthTextField
                    autoComplete="new-password"
                    label="Confirm password"
                    onChangeText={setConfirmPassword}
                    placeholder="Re-enter your password"
                    secureTextEntry
                    value={confirmPassword}
                  />
                )}

                {!isSignup && (
                  <View style={styles.loginOptions}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: rememberMe }}
                      onPress={() => setRememberMe((checked) => !checked)}
                      style={styles.rememberOption}>
                      <View style={[styles.checkbox, rememberMe && styles.checkedBox]}>
                        {rememberMe && <Text style={styles.checkmark}>✓</Text>}
                      </View>
                      <Text style={styles.optionLabel}>Remember me</Text>
                    </Pressable>
                    <Link asChild href="/forgot-password">
                      <Pressable accessibilityRole="link">
                        <Text style={styles.forgotLink}>Forgot password?</Text>
                      </Pressable>
                    </Link>
                  </View>
                )}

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
                    {isSubmitting ? 'Please wait...' : isSignup ? 'Create account' : 'Log in'}
                  </Text>
                </Pressable>
              </View>
            </AuthEntrance>

            <AuthEntrance delay={180}>
              <View style={styles.footer}>
                <Text style={styles.footerText}>
                  {isSignup ? 'Already have an account?' : "Don't have an account?"}
                </Text>
                <Link asChild href={isSignup ? '/' : '/signup'}>
                  <Pressable accessibilityRole="link">
                    <Text style={styles.footerLink}>
                      {isSignup ? 'Log in' : 'Sign up'}
                    </Text>
                  </Pressable>
                </Link>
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
  contactSection: {
    gap: 10,
  },
  loginOptions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -4,
  },
  rememberOption: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  checkbox: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A8B4C7',
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  checkedBox: {
    borderColor: '#123C91',
    backgroundColor: '#123C91',
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 17,
  },
  optionLabel: {
    color: '#536177',
    fontSize: 13,
  },
  forgotLink: {
    color: '#123C91',
    fontSize: 13,
    fontWeight: '600',
  },
  sectionLabel: {
    color: '#202B3D',
    fontSize: 14,
    fontWeight: '600',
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
