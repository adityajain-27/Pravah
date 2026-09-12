import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { forgotPassword, resetPassword } from '../../src/services/authService';

export default function ForgotScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRequestOtp() {
    if (!identifier.trim()) { Alert.alert('Required', 'Enter your email or phone.'); return; }
    setLoading(true);
    try {
      await forgotPassword(identifier.trim());
      setStep(2);
      Alert.alert('OTP Sent', 'Check your email for the 6-digit code.');
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.message || 'Could not send OTP.');
    } finally { setLoading(false); }
  }

  async function handleReset() {
    if (!otp.trim() || !newPassword.trim()) { Alert.alert('Required', 'Enter OTP and new password.'); return; }
    setLoading(true);
    try {
      await resetPassword(identifier.trim(), otp.trim(), newPassword);
      Alert.alert('Success', 'Password reset. Please sign in.', [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.message || 'Reset failed.');
    } finally { setLoading(false); }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { paddingTop: insets.top + 20 }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back to Login</Text>
        </TouchableOpacity>

        <Text style={styles.title}>{step === 1 ? 'Forgot Password' : 'Reset Password'}</Text>
        <Text style={styles.subtitle}>
          {step === 1
            ? 'Enter your email to receive a verification code.'
            : `Enter the OTP sent to ${identifier} and your new password.`}
        </Text>

        <View style={styles.formCard}>
          {step === 1 ? (
            <>
              <Text style={styles.label}>EMAIL OR PHONE</Text>
              <TextInput
                style={styles.input}
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="your.email@pravah.gov.in"
                placeholderTextColor={colors.textTertiary}
              />
              <TouchableOpacity
                style={[styles.cta, loading && { opacity: 0.7 }]}
                onPress={handleRequestOtp}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.ctaText}>Send OTP →</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.label}>6-DIGIT OTP</Text>
              <TextInput
                style={styles.input}
                value={otp}
                onChangeText={setOtp}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="123456"
                placeholderTextColor={colors.textTertiary}
              />
              <Text style={[styles.label, { marginTop: 18 }]}>NEW PASSWORD</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="••••••••"
                placeholderTextColor={colors.textTertiary}
              />
              <TouchableOpacity
                style={[styles.cta, loading && { opacity: 0.7 }]}
                onPress={handleReset}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.ctaText}>Reset Password →</Text>}
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: 24, paddingBottom: 40 },
  backBtn: { marginBottom: 20 },
  backText: { ...typography.caption, color: colors.blue },
  title: { ...typography.h1, color: colors.textPrimary, marginBottom: 8 },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: 24, lineHeight: 22 },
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
  cta: {
    backgroundColor: colors.charcoal,
    paddingVertical: 16,
    borderRadius: radius.lg,
    alignItems: 'center',
    marginTop: 24,
    ...shadows.button,
  },
  ctaText: { ...typography.pill, color: colors.textOnDark, fontSize: 16 },
});
