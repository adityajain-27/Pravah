import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';

const { width } = Dimensions.get('window');

const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', accent: colors.sky },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', accent: colors.peach },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', accent: colors.lavender },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া', accent: colors.mint },
] as const;

export default function LanguageScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState('en');

  const handleContinue = () => {
    router.push('/(auth)/role');
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 20 }]}>
      {/* Step label */}
      <View style={styles.stepRow}>
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>STEP 1 OF 3</Text>
        </View>
      </View>

      <Text style={styles.title}>Choose your{'\n'}language</Text>
      <Text style={styles.subtitle}>
        This will set the interface language for the entire app.
      </Text>

      {/* Language Cards - bento 2×2 grid */}
      <View style={styles.grid}>
        {LANGUAGES.map((lang) => {
          const active = selected === lang.code;
          return (
            <TouchableOpacity
              key={lang.code}
              style={[
                styles.card,
                { backgroundColor: active ? lang.accent : colors.card },
                active && styles.cardActive,
              ]}
              onPress={() => setSelected(lang.code)}
              activeOpacity={0.85}
            >
              <Text style={[styles.cardNative, active && styles.cardNativeActive]}>
                {lang.native}
              </Text>
              <Text style={[styles.cardLabel, active && styles.cardLabelActive]}>
                {lang.label}
              </Text>
              {active && (
                <View style={styles.checkCircle}>
                  <Text style={styles.checkMark}>✓</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flex: 1 }} />

      {/* Continue CTA */}
      <View style={{ paddingBottom: insets.bottom + 16 }}>
        <TouchableOpacity style={styles.cta} onPress={handleContinue} activeOpacity={0.85}>
          <Text style={styles.ctaText}>Continue →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24 },
  stepRow: { marginBottom: 28 },
  stepPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.mintMuted,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  stepText: { ...typography.label, color: '#2D7A5A' },
  title: { ...typography.h1, color: colors.textPrimary, marginBottom: 8 },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: 32 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  card: {
    width: (width - 62) / 2,
    borderRadius: radius.card,
    padding: 22,
    minHeight: 120,
    justifyContent: 'flex-end',
    borderWidth: 1.5,
    borderColor: colors.border,
    position: 'relative',
    ...shadows.card,
  },
  cardActive: { borderColor: colors.charcoal, borderWidth: 2 },
  cardNative: { ...typography.h2, color: colors.textPrimary, marginBottom: 4 },
  cardNativeActive: { color: colors.charcoal },
  cardLabel: { ...typography.caption, color: colors.textSecondary },
  cardLabelActive: { color: colors.charcoalSoft },
  checkCircle: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  cta: {
    backgroundColor: colors.charcoal,
    paddingVertical: 18,
    borderRadius: radius.lg,
    alignItems: 'center',
    ...shadows.button,
  },
  ctaText: { ...typography.pill, color: colors.textOnDark, fontSize: 16 },
});
