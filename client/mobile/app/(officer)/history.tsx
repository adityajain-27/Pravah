import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import { getMyFieldReports, FieldReport } from '../../src/services/fieldReportService';

export default function OfficerHistoryScreen() {
  const insets = useSafeAreaInsets();
  const [reports, setReports] = useState<FieldReport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadReports(); }, []);

  async function loadReports() {
    setLoading(true);
    const data = await getMyFieldReports();
    setReports(data);
    setLoading(false);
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
              {item.location_name && <Text style={styles.locText}>📍 {item.location_name}</Text>}
              {item.note && <Text style={styles.noteText}>"{item.note}"</Text>}
              
              <Text style={styles.dateText}>{new Date(item.captured_at).toLocaleString()}</Text>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No reports yet</Text>
              <Text style={styles.emptyDesc}>Reports you submit will appear here.</Text>
            </View>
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
  noteText: { ...typography.body, fontSize: 13, color: colors.textSecondary, fontStyle: 'italic', marginBottom: 12 },
  dateText: { ...typography.caption, color: colors.textTertiary, alignSelf: 'flex-end' },
  empty: { alignItems: 'center', marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 8 },
  emptyDesc: { ...typography.body, color: colors.textSecondary },
});
