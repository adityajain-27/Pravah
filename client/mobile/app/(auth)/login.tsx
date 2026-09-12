import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { login } from '../../src/services/authService';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { role } = useLocalSearchParams<{ role: string }>();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const isDriver = role === 'driver';

  async function handleLogin() {
    if (!identifier.trim() || !password.trim()) {
      Alert.alert('Required', 'Enter your email/phone and password.');
      return;
    }
    setLoading(true);
    try {
      await login(identifier.trim(), password);
      if (isDriver) router.replace('/(driver)/dashboard');
      else router.replace('/(officer)/report');
    } catch (e: any) {   
      const msg = e?.response?.data?.message || e?.message || 'Login failed';
      Alert.alert('Login Error', msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { paddingTop: insets.top + 20 }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.stepRow}>
          <View style={styles.stepPill}>
            <Text style={styles.stepText}>STEP 3 OF 3</Text>
          </View>
        </View>

        <Text style={styles.title}>Sign in</Text>
        <Text style={styles.subtitle}>
          {isDriver
            ? 'Access your convoy dashboard & live routing.'
            : 'Access ground-truth reporting & field tools.'}
        </Text>

        {/* Role badge */}
        <View style={[styles.roleBadge, { backgroundColor: isDriver ? colors.peachMuted : colors.lavenderMuted }]}>
          <Text style={styles.roleBadgeIcon}>{isDriver ? '🚛' : '🏗️'}</Text>
          <Text style={[styles.roleBadgeText, { color: isDriver ? '#9B5E0E' : '#5E0E9B' }]}>
            {isDriver ? 'DRIVER' : 'FIELD OFFICER'}
          </Text>
        </View>

        {/* Form */}
        <View style={styles.formCard}>
          <Text style={styles.label}>EMAIL OR PHONE</Text>
          <TextInput
            style={styles.input}
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="driver@pravah.gov.in"
            placeholderTextColor={colors.textTertiary}
          />

          <Text style={[styles.label, { marginTop: 18 }]}>PASSWORD</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            placeholderTextColor={colors.textTertiary}
          />

          <TouchableOpacity onPress={() => router.push('/(auth)/forgot')} style={styles.forgotLink}>
            <Text style={styles.forgotText}>Forgot password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.cta, loading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={colors.textOnDark} />
            ) : (
              <Text style={styles.ctaText}>Sign In →</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 24, paddingBottom: 40 },
  stepRow: { marginBottom: 28 },
  stepPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.skyMuted,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  stepText: { ...typography.label, color: '#2A6B8A' },
  title: { ...typography.h1, color: colors.textPrimary, marginBottom: 8 },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: 20 },
  roleBadge: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.sm,
    marginBottom: 24,
  },
  roleBadgeIcon: { fontSize: 18 },
  roleBadgeText: { ...typography.label },
  formCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  label: { ...typography.label, color: colors.textSecondary, marginBottom: 8 },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: colors.textPrimary,
  },
  forgotLink: { alignSelf: 'flex-end', marginTop: 12, marginBottom: 4 },
  forgotText: { ...typography.caption, color: colors.blue },
  cta: {
    backgroundColor: colors.charcoal,
    paddingVertical: 16,
    borderRadius: radius.lg,
    alignItems: 'center',
    marginTop: 20,
    ...shadows.button,
  },
  ctaText: { ...typography.pill, color: colors.textOnDark, fontSize: 16 },
});
