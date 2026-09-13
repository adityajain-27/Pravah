import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { getMe, logout, getReliability, User, Reliability } from '../../src/services/authService';

export default function OfficerProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  
  const [user, setUser] = useState<User | null>(null);
  const [score, setScore] = useState<Reliability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadProfile(); }, []);

  // Both values come from the DB. This used to fall back to a fabricated
  // "Demo Officer" when getMe() returned null, and the reliability numbers
  // were hardcoded (0.92 / 45 / 3) under a "Simulate score fetch" comment —
  // GET /users/:id/reliability was already built and already wired into
  // authService, just never called.
  async function loadProfile() {
    setLoading(true);
    try {
      const u = await getMe();
      if (!u) throw new Error('Could not load your profile — please sign in again.');
      setUser(u);
      // Reliability is secondary: a failure here shouldn't blank the whole
      // screen, so it renders as "—" instead.
      setScore(await getReliability(u.user_id));
      setError(null);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not load profile');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await logout();
    router.replace('/(auth)/role');
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Profile</Text>
      </View>
      
      <ScrollView contentContainerStyle={styles.scroll}>
        {error && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={loadProfile}>
              <Text style={styles.errorRetry}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading && !user ? (
          <ActivityIndicator color={colors.charcoal} style={{ marginTop: 24 }} />
        ) : user ? (
          <>
            <View style={styles.profileCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{user.name?.charAt(0) ?? '?'}</Text>
              </View>
              <Text style={styles.name}>{user.name}</Text>
              <Text style={styles.email}>{user.email || user.phone}</Text>
              <View style={styles.roleTag}>
                <Text style={styles.roleText}>{user.role?.toUpperCase().replace(/_/g, ' ')}</Text>
              </View>
            </View>

            <View style={styles.scoreCard}>
              <Text style={styles.scoreTitle}>Reliability Score</Text>
              <Text style={styles.scoreDesc}>
                Based on the accuracy of your past field reports. High scores allow automatic AI verification.
              </Text>

              <View style={styles.scoreRow}>
                <View style={styles.scoreMetric}>
                  <Text style={styles.scoreVal}>
                    {score ? `${(score.reliability * 100).toFixed(0)}%` : '—'}
                  </Text>
                  <Text style={styles.scoreLabel}>TRUST</Text>
                </View>
                <View style={styles.scoreMetric}>
                  <Text style={[styles.scoreVal, { color: colors.green }]}>
                    {score?.reports_confirmed ?? '—'}
                  </Text>
                  <Text style={styles.scoreLabel}>CONFIRMED</Text>
                </View>
                <View style={styles.scoreMetric}>
                  <Text style={[styles.scoreVal, { color: colors.red }]}>
                    {score?.reports_rejected ?? '—'}
                  </Text>
                  <Text style={styles.scoreLabel}>REJECTED</Text>
                </View>
              </View>
            </View>
          </>
        ) : null}

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 20 },
  title: { ...typography.h1, color: colors.textPrimary },
  scroll: { padding: 20, paddingBottom: 40 },
  profileCard: { backgroundColor: colors.card, padding: 32, borderRadius: radius.card, alignItems: 'center', marginBottom: 20, borderWidth: 1, borderColor: colors.border, ...shadows.card },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  avatarText: { fontSize: 32, fontWeight: '700', color: colors.charcoal },
  name: { ...typography.h2, color: colors.textPrimary, marginBottom: 4 },
  email: { ...typography.body, color: colors.textSecondary, marginBottom: 16 },
  roleTag: { backgroundColor: colors.lavenderMuted, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  roleText: { fontSize: 11, fontWeight: '700', color: '#5E0E9B', letterSpacing: 0.5 },
  
  scoreCard: { backgroundColor: colors.charcoal, padding: 24, borderRadius: radius.card, marginBottom: 32, ...shadows.cardLifted },
  scoreTitle: { ...typography.h3, color: '#FFF', marginBottom: 8 },
  scoreDesc: { ...typography.caption, color: 'rgba(255,255,255,0.6)', lineHeight: 18, marginBottom: 24 },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between' },
  scoreMetric: { alignItems: 'center' },
  scoreVal: { fontSize: 24, fontWeight: '800', color: '#FFF', marginBottom: 4 },
  scoreLabel: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.4)', letterSpacing: 1 },
  
  logoutBtn: { backgroundColor: colors.card, paddingVertical: 18, borderRadius: radius.lg, alignItems: 'center', borderWidth: 1, borderColor: colors.red },
  logoutText: { ...typography.pill, color: colors.red, fontSize: 16 },

  errorCard: {
    backgroundColor: colors.redMuted,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: { ...typography.caption, color: colors.red, flex: 1 },
  errorRetry: { ...typography.caption, color: colors.red, fontWeight: '800' },
});
