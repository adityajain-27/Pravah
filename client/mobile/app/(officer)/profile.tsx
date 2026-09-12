import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { getMe, logout, getReliability, User } from '../../src/services/authService';

export default function OfficerProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  
  const [user, setUser] = useState<User | null>(null);
  const [score, setScore] = useState<any>(null);

  useEffect(() => { loadProfile(); }, []);

  async function loadProfile() {
    const u = await getMe();
    setUser(u || { user_id: '1', name: 'Demo Officer', email: 'officer@pravah.gov.in', role: 'district_officer' } as any);
    
    // Simulate score fetch
    setScore({ trustScore: 0.92, confirmed: 45, rejected: 3 });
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
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user?.name?.charAt(0) || 'O'}</Text>
          </View>
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.email}>{user?.email || user?.phone}</Text>
          <View style={styles.roleTag}>
            <Text style={styles.roleText}>{user?.role?.toUpperCase().replace('_', ' ')}</Text>
          </View>
        </View>

        <View style={styles.scoreCard}>
          <Text style={styles.scoreTitle}>AI Reliability Score</Text>
          <Text style={styles.scoreDesc}>
            Based on the accuracy of your past field reports. High scores allow automatic AI verification.
          </Text>
          
          <View style={styles.scoreRow}>
            <View style={styles.scoreMetric}>
              <Text style={styles.scoreVal}>{(score?.trustScore * 100).toFixed(0)}%</Text>
              <Text style={styles.scoreLabel}>TRUST</Text>
            </View>
            <View style={styles.scoreMetric}>
              <Text style={[styles.scoreVal, { color: colors.green }]}>{score?.confirmed}</Text>
              <Text style={styles.scoreLabel}>CONFIRMED</Text>
            </View>
            <View style={styles.scoreMetric}>
              <Text style={[styles.scoreVal, { color: colors.red }]}>{score?.rejected}</Text>
              <Text style={styles.scoreLabel}>REJECTED</Text>
            </View>
          </View>
        </View>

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
});
