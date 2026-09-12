import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';

const { width } = Dimensions.get('window');

const ROLES = [
  {
    id: 'driver',
    icon: '🚛',
    title: 'Convoy Driver',
    description: 'Live navigation, bridge clearance, landslide alerts & OSRM rerouting.',
    accent: colors.peach,
    accentMuted: colors.peachMuted,
  },
  {
    id: 'officer',
    icon: '🏗️',
    title: 'Field Officer',
    description: 'Report live disruptions with camera, AI verification & ground-truth ingestion.',
    accent: colors.lavender,
    accentMuted: colors.lavenderMuted,
  },
] as const;

export default function RoleScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<'driver' | 'officer' | null>(null);

  const handleContinue = () => {
    if (!selected) return;
    router.push({ pathname: '/(auth)/login', params: { role: selected } });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 20 }]}>
      <View style={styles.stepRow}>
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>STEP 2 OF 3</Text>
        </View>
      </View>

      <Text style={styles.title}>Who are you?</Text>
      <Text style={styles.subtitle}>Your role shapes your entire dashboard experience.</Text>

      <View style={styles.cards}>
        {ROLES.map((role) => {
          const active = selected === role.id;
          return (
            <TouchableOpacity
              key={role.id}
              style={[
                styles.card,
                { backgroundColor: active ? role.accent : colors.card },
                active && styles.cardActive,
              ]}
              onPress={() => setSelected(role.id as any)}
              activeOpacity={0.85}
            >
              <View style={[styles.iconBox, { backgroundColor: active ? 'rgba(255,255,255,0.6)' : role.accentMuted }]}>
                <Text style={styles.icon}>{role.icon}</Text>
              </View>
              <Text style={[styles.cardTitle, active && { color: colors.charcoal }]}>{role.title}</Text>
              <Text style={[styles.cardDesc, active && { color: colors.charcoalSoft }]}>{role.description}</Text>
              {active && (
                <View style={styles.selectedPill}>
                  <Text style={styles.selectedText}>SELECTED</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flex: 1 }} />

      <View style={{ paddingBottom: insets.bottom + 16 }}>
        <TouchableOpacity
          style={[styles.cta, !selected && styles.ctaDisabled]}
          onPress={handleContinue}
          disabled={!selected}
          activeOpacity={0.85}
        >
          <Text style={styles.ctaText}>Continue to Login →</Text>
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
    backgroundColor: colors.lemonMuted,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  stepText: { ...typography.label, color: '#8B7A2E' },
  title: { ...typography.h1, color: colors.textPrimary, marginBottom: 8 },
  subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: 28 },
  cards: { gap: 16 },
  card: {
    borderRadius: radius.card,
    padding: 24,
    borderWidth: 1.5,
    borderColor: colors.border,
    position: 'relative',
    ...shadows.card,
  },
  cardActive: { borderColor: colors.charcoal, borderWidth: 2 },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  icon: { fontSize: 28 },
  cardTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 6 },
  cardDesc: { ...typography.body, color: colors.textSecondary, lineHeight: 20 },
  selectedPill: {
    position: 'absolute',
    top: 18,
    right: 18,
    backgroundColor: colors.charcoal,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  selectedText: { ...typography.label, color: colors.textOnDark, fontSize: 10 },
  cta: {
    backgroundColor: colors.charcoal,
    paddingVertical: 18,
    borderRadius: radius.lg,
    alignItems: 'center',
    ...shadows.button,
  },
  ctaDisabled: { opacity: 0.35 },
  ctaText: { ...typography.pill, color: colors.textOnDark, fontSize: 16 },
});
