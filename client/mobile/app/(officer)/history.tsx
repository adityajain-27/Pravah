import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { getMyFieldReports, FieldReport } from '../../src/services/fieldReportService';
import { getMe } from '../../src/services/authService';

export default function OfficerHistoryScreen() {
  const insets = useSafeAreaInsets();
  const [reports, setReports] = useState<FieldReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadReports(); }, []);

  // "My reports" needs the caller's own id: GET /field-reports returns the
  // whole district (no reporter filter server-side), so the filtering
  // happens in the service against this id.
  async function loadReports() {
    setLoading(true);
    try {
      const me = await getMe();
      setReports(await getMyFieldReports(me?.user_id));
      setError(null);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not load your reports');
    } finally {
      setLoading(false);
    }
  }

  function getStatusColor(status: string) {
    if (status === 'confirmed') return colors.green;
    if (status === 'rejected') return colors.red;
    return colors.orange;
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Report History</Text>
        <TouchableOpacity onPress={loadReports}>
          <Text style={styles.refreshText}>{loading ? 'Loading...' : '↻ Refresh'}</Text>
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={loadReports}>
            <Text style={styles.errorRetry}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={colors.charcoal} style={{ marginTop: 20 }} />
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(r) => String(r.report_id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.reportId}>REP-{item.report_id}</Text>
                <View style={[styles.statusPill, { backgroundColor: getStatusColor(item.status) + '20' }]}>
                  <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>
                    {item.status.toUpperCase()}
                  </Text>
                </View>
              </View>

              <Text style={styles.typeText}>{item.type.toUpperCase()}</Text>
              {/* Coordinates, not a place name — the API returns lat/lon and
                  has no location_name column. */}
              {item.lat != null && item.lon != null && (
                <Text style={styles.locText}>
                  📍 {item.lat.toFixed(4)}, {item.lon.toFixed(4)}
                </Text>
              )}
              <Text style={styles.locText}>
                {item.severity.toUpperCase()}
                {item.photo_keys?.length ? ` · ${item.photo_keys.length} photo` : ''}
              </Text>

              <Text style={styles.dateText}>{new Date(item.captured_at).toLocaleString()}</Text>
            </View>
          )}
          ListEmptyComponent={
            error ? null : (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No reports yet</Text>
                <Text style={styles.emptyDesc}>Reports you submit will appear here.</Text>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  title: { ...typography.h2, color: colors.textPrimary },
  refreshText: { ...typography.caption, color: colors.blue },
  list: { padding: 20, gap: 14 },
  card: { backgroundColor: colors.card, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, ...shadows.soft },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  reportId: { ...typography.label, color: colors.textTertiary },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  statusText: { fontSize: 10, fontWeight: '800' },
  typeText: { ...typography.h3, fontSize: 16, marginBottom: 6 },
  locText: { ...typography.caption, color: colors.textSecondary, marginBottom: 8 },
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
  dateText: { ...typography.caption, color: colors.textTertiary, alignSelf: 'flex-end' },
  empty: { alignItems: 'center', marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 8 },
  emptyDesc: { ...typography.body, color: colors.textSecondary },
});
