import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import {
  getMyAlerts,
  acknowledgeAlert,
  alertTitle,
  alertBody,
  DriverAlert,
  AlertSeverity,
} from '../../src/services/alertService';

// Keys are schema.prisma::AlertSeverity — info/warning/critical/emergency.
// The old map used critical/high/medium/low, which the API never returns,
// so every real alert fell through to the "medium" default.
const SEVERITY_CONFIG: Record<AlertSeverity, { bg: string; color: string; icon: string }> = {
  emergency: { bg: colors.redMuted, color: colors.red, icon: '🚨' },
  critical: { bg: colors.redMuted, color: colors.red, icon: '🚨' },
  warning: { bg: colors.orangeMuted, color: colors.orange, icon: '⚠️' },
  info: { bg: colors.blueMuted, color: colors.blue, icon: 'ℹ️' },
};

export default function DriverAlertsScreen() {
  const insets = useSafeAreaInsets();
  const [alerts, setAlerts] = useState<DriverAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadAlerts(); }, []);

  async function loadAlerts() {
    setLoading(true);
    try {
      setAlerts(await getMyAlerts());
      setError(null);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not load alerts');
    } finally {
      setLoading(false);
    }
  }

  async function handleAck(notificationId: number) {
    // Optimistic, but reverted if the PATCH fails — the previous version
    // swallowed the error, so the tick stayed on screen while nothing was
    // written and the alert came back unread on the next refresh.
    const stamp = new Date().toISOString();
    setAlerts((prev) =>
      prev.map((a) => (a.notification_id === notificationId ? { ...a, read_at: stamp } : a)),
    );
    try {
      await acknowledgeAlert(notificationId);
    } catch (e: any) {
      setAlerts((prev) =>
        prev.map((a) => (a.notification_id === notificationId ? { ...a, read_at: null } : a)),
      );
      setError(e?.response?.data?.error?.message || e?.message || 'Could not acknowledge');
    }
  }

  function timeAgo(dateStr: string) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Alerts</Text>
        <TouchableOpacity onPress={loadAlerts}>
          <Text style={styles.refreshText}>{loading ? 'Loading...' : '↻ Refresh'}</Text>
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={loadAlerts}>
            <Text style={styles.errorRetry}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={colors.charcoal} style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => String(item.notification_id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const severity = item.alert?.severity ?? 'info';
            const config = SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.info;
            const acked = item.read_at !== null;
            return (
              <View style={[styles.card, acked && styles.cardAcked]}>
                <View style={styles.cardTop}>
                  <View style={[styles.severityPill, { backgroundColor: config.bg }]}>
                    <Text style={[styles.severityText, { color: config.color }]}>
                      {config.icon} {severity.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
                </View>

                <Text style={styles.cardTitle}>{alertTitle(item.alert)}</Text>
                <Text style={styles.cardBody}>{alertBody(item.alert)}</Text>

                {!acked && (
                  <TouchableOpacity
                    style={styles.ackBtn}
                    onPress={() => handleAck(item.notification_id)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.ackText}>Acknowledge ✓</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
          ListEmptyComponent={
            error ? null : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🔕</Text>
                <Text style={styles.emptyTitle}>No alerts</Text>
                <Text style={styles.emptyDesc}>You&apos;re all clear. No disruptions on your route.</Text>
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16,
  },
  title: { ...typography.h2, color: colors.textPrimary },
  refreshText: { ...typography.caption, color: colors.blue },
  list: { paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  cardAcked: { opacity: 0.55 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  severityPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  severityText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  time: { ...typography.caption, color: colors.textTertiary },
  cardTitle: { ...typography.h3, color: colors.textPrimary, fontSize: 15, marginBottom: 6 },
  cardBody: { ...typography.body, color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  errorCard: {
    backgroundColor: colors.redMuted,
    borderRadius: radius.md,
    padding: 14,
    marginHorizontal: 20,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: { ...typography.caption, color: colors.red, flex: 1 },
  errorRetry: { ...typography.caption, color: colors.red, fontWeight: '800' },
  ackBtn: {
    backgroundColor: colors.charcoal,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  ackText: { ...typography.pill, color: colors.textOnDark },
  emptyCard: { backgroundColor: colors.card, borderRadius: radius.card, padding: 40, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  emptyIcon: { fontSize: 36, marginBottom: 8 },
  emptyTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 4 },
  emptyDesc: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
});
