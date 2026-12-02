import { useEffect, useState } from 'react';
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

import { formatSierraLeonePhone, signIn, signUp } from '@/lib/auth-api';
import {
  clearRememberedContact,
  getAuthSession,
  getRememberedContact,
  getSignedInHomeRoute,
  saveAuthSession,
  saveRememberedContact,
} from '@/lib/auth-session';

import { AuthEntrance } from './auth-entrance';
import { AuthMethodSwitch } from './auth-method-switch';
import type { AuthMethod } from './auth-method-switch';
import { AuthTextField } from './auth-text-field';
import { CocoaDropletPattern } from './cocoa-droplet-pattern';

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
          router.replace(getSignedInHomeRoute(session.user.role));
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

  useEffect(() => {
    let active = true;
    void getRememberedContact()
      .then((remembered) => {
        if (!active || !remembered) return;
        setMethod(remembered.method);
        if (remembered.method === 'email') {
          setEmail(remembered.value);
        } else {
          setPhone(remembered.value);
        }
        setRememberMe(true);
      })
      .catch(() => {
        // Remembered contact details are optional; ignore storage failures.
      });

    return () => {
      active = false;
    };
  }, []);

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
      if (!isSignup) {
        try {
          if (rememberMe) {
            await saveRememberedContact({ method, value: contact });
          } else {
            await clearRememberedContact();
          }
        } catch {
          // A storage failure should not block an otherwise successful sign-in.
        }
      }
      await saveAuthSession(session);
      router.replace(getSignedInHomeRoute(session.user.role));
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
                  labelAction={
                    isSignup
                      ? undefined
                      : {
                          label: 'Forgot password?',
                          onPress: () => router.push('/forgot-password'),
                        }
                  }
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  secureTextEntry
                  value={password}
                />

                {!isSignup && (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: rememberMe }}
                    onPress={() => setRememberMe((current) => !current)}
                    style={styles.rememberRow}>
                    <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                      {rememberMe && <Text style={styles.checkboxMark}>✓</Text>}
                    </View>
                    <Text style={styles.rememberLabel}>Remember my email or phone number</Text>
                  </Pressable>
                )}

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
            <AuthEntrance delay={220}>
              <Link asChild href="/marketplace">
                <Pressable accessibilityRole="link" style={styles.marketplaceLink}>
                  <Text style={styles.marketplaceLinkText}>Browse the cocoa marketplace</Text>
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
  contactSection: {
    gap: 10,
  },
  sectionLabel: {
    color: '#202B3D',
    fontSize: 14,
    fontWeight: '600',
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -4,
  },
  checkbox: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#B7C2D4',
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
  },
  checkboxChecked: {
    borderColor: '#123C91',
    backgroundColor: '#123C91',
  },
  checkboxMark: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 16,
  },
  rememberLabel: {
    flex: 1,
    color: '#4A576B',
    fontSize: 14,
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
  marketplaceLink: {
    alignSelf: 'center',
    paddingVertical: 15,
  },
  marketplaceLinkText: {
    color: '#087443',
    fontSize: 14,
    fontWeight: '700',
  },
});
