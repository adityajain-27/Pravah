import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { getMyAlerts, acknowledgeAlert, Alert as AlertItem } from '../../src/services/alertService';

const SEVERITY_CONFIG = {
  critical: { bg: colors.redMuted, color: colors.red, icon: '🚨' },
  high: { bg: colors.orangeMuted, color: colors.orange, icon: '⚠️' },
  medium: { bg: colors.blueMuted, color: colors.blue, icon: '📋' },
  low: { bg: colors.greenMuted, color: colors.green, icon: 'ℹ️' },
};

export default function DriverAlertsScreen() {
  const insets = useSafeAreaInsets();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadAlerts(); }, []);

  async function loadAlerts() {
    setLoading(true);
    const data = await getMyAlerts();
    setAlerts(data);
    setLoading(false);
  }

  async function handleAck(id: number) {
    await acknowledgeAlert(id);
    setAlerts((prev) => prev.map((a) => (a.alert_id === id ? { ...a, acknowledged: true } : a)));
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

      {loading ? (
        <ActivityIndicator color={colors.charcoal} style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => String(item.alert_id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const config = SEVERITY_CONFIG[item.severity] || SEVERITY_CONFIG.medium;
            return (
              <View style={[styles.card, item.acknowledged && styles.cardAcked]}>
                <View style={styles.cardTop}>
                  <View style={[styles.severityPill, { backgroundColor: config.bg }]}>
                    <Text style={[styles.severityText, { color: config.color }]}>
                      {config.icon} {item.severity.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
                </View>

                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardBody}>{item.body}</Text>

                {item.disruption && (
                  <View style={styles.disruptionTag}>
                    <Text style={styles.disruptionText}>
                      🎯 {item.disruption.type?.toUpperCase()} • Confidence: {((item.disruption.confidence || 0.85) * 100).toFixed(0)}%
                    </Text>
                  </View>
                )}

                {!item.acknowledged && (
                  <TouchableOpacity
                    style={styles.ackBtn}
                    onPress={() => handleAck(item.alert_id)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.ackText}>Acknowledge ✓</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>🔕</Text>
              <Text style={styles.emptyTitle}>No alerts</Text>
              <Text style={styles.emptyDesc}>You're all clear. No disruptions on your route.</Text>
            </View>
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
  disruptionTag: { backgroundColor: colors.bg, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, marginBottom: 12 },
  disruptionText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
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
