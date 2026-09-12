import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography, spacing } from '../../src/theme';
import { getMyTrips, Trip } from '../../src/services/tripService';

export default function DriverDashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadTrips(); }, []);

  async function loadTrips() {
    setLoading(true);
    const data = await getMyTrips();
    setTrips(data);
    setLoading(false);
  }

  const activeTrip = trips.find((t) => t.status === 'in_transit' || t.status === 'delayed');
  const upcomingTrips = trips.filter((t) => t.status === 'assigned');

  const etaString = activeTrip?.eta_p90
    ? new Date(activeTrip.eta_p90).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '--:--';

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        data={upcomingTrips}
        keyExtractor={(item) => String(item.trip_id)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        ListHeaderComponent={
          <>
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={styles.greeting}>Good morning</Text>
                <Text style={styles.headerTitle}>Driver Dashboard</Text>
              </View>
              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={() => router.replace('/(auth)/role')}
              >
                <Text style={styles.logoutText}>Switch</Text>
              </TouchableOpacity>
            </View>

            {/* Active Trip Card */}
            {activeTrip ? (
              <TouchableOpacity
                style={styles.activeCard}
                activeOpacity={0.9}
                onPress={() => router.push('/(driver)/map')}
              >
                <View style={styles.activeTopRow}>
                  <View style={[styles.statusPill, activeTrip.status === 'delayed' ? styles.delayPill : styles.transitPill]}>
                    <Text style={styles.statusText}>
                      {activeTrip.status === 'delayed' ? '⚠️ DELAYED' : '🟢 IN TRANSIT'}
                    </Text>
                  </View>
                  <Text style={styles.tripId}>TR-{activeTrip.trip_id}</Text>
                </View>

                <View style={styles.routeRow}>
                  <View style={styles.routePoint}>
                    <View style={[styles.dot, { backgroundColor: colors.green }]} />
                    <Text style={styles.routeCity}>{activeTrip.origin_name || 'Origin'}</Text>
                  </View>
                  <View style={styles.routeLine} />
                  <View style={styles.routePoint}>
                    <View style={[styles.dot, { backgroundColor: colors.red }]} />
                    <Text style={styles.routeCity}>{activeTrip.destination_name || 'Destination'}</Text>
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{activeTrip.distance_km || '--'}</Text>
                    <Text style={styles.statLabel}>KM</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{etaString}</Text>
                    <Text style={styles.statLabel}>ETA (P90)</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{activeTrip.vehicle?.reg_no || '--'}</Text>
                    <Text style={styles.statLabel}>VEHICLE</Text>
                  </View>
                </View>

                {activeTrip.shipment && (
                  <View style={styles.cargoTag}>
                    <Text style={styles.cargoText}>
                      📦 {activeTrip.shipment.commodity_type?.toUpperCase()} CARGO
                    </Text>
                  </View>
                )}

                <View style={styles.mapHint}>
                  <Text style={styles.mapHintText}>Tap to open live navigation map →</Text>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={styles.noActiveCard}>
                <Text style={styles.noActiveIcon}>🛣️</Text>
                <Text style={styles.noActiveTitle}>No active trip</Text>
                <Text style={styles.noActiveDesc}>Your next assigned trip will appear here.</Text>
              </View>
            )}

            {/* Upcoming section header */}
            {upcomingTrips.length > 0 && (
              <Text style={styles.sectionTitle}>Upcoming Trips ({upcomingTrips.length})</Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.upcomingCard}>
            <View style={styles.ucTopRow}>
              <Text style={styles.ucTripId}>TR-{item.trip_id}</Text>
              <View style={styles.assignedPill}>
                <Text style={styles.assignedText}>ASSIGNED</Text>
              </View>
            </View>
            <Text style={styles.ucRoute}>
              {item.origin_name} → {item.destination_name}
            </Text>
            <View style={styles.ucMeta}>
              <Text style={styles.ucMetaText}>📦 {item.shipment?.commodity_type || 'cargo'}</Text>
              <Text style={styles.ucMetaText}>📏 {item.distance_km || '--'} km</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          loading ? <ActivityIndicator color={colors.charcoal} style={{ marginTop: 20 }} /> : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  greeting: { ...typography.caption, color: colors.textSecondary },
  headerTitle: { ...typography.h2, color: colors.textPrimary },
  logoutBtn: { backgroundColor: colors.cardAlt, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  logoutText: { ...typography.caption, color: colors.textSecondary },
  // Active trip card
  activeCard: {
    backgroundColor: colors.charcoal,
    borderRadius: radius.card,
    padding: 24,
    marginBottom: 24,
    ...shadows.cardLifted,
  },
  activeTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  statusPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  transitPill: { backgroundColor: 'rgba(52, 199, 89, 0.2)' },
  delayPill: { backgroundColor: 'rgba(255, 149, 0, 0.2)' },
  statusText: { fontSize: 11, fontWeight: '800', color: '#FFF', letterSpacing: 0.5 },
  tripId: { ...typography.caption, color: 'rgba(255,255,255,0.5)' },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  routePoint: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  routeLine: { flex: 1, height: 2, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 1 },
  routeCity: { fontSize: 14, fontWeight: '700', color: '#FFF' },
  statsRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.md, padding: 14, marginBottom: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 15, fontWeight: '800', color: '#FFF' },
  statLabel: { fontSize: 9, fontWeight: '600', color: 'rgba(255,255,255,0.45)', marginTop: 2, letterSpacing: 0.5 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.1)' },
  cargoTag: { backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, alignSelf: 'flex-start', marginBottom: 14 },
  cargoText: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.7)', letterSpacing: 0.5 },
  mapHint: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', paddingTop: 12 },
  mapHintText: { fontSize: 12, color: 'rgba(255,255,255,0.4)', textAlign: 'center' },
  // No active
  noActiveCard: { backgroundColor: colors.card, borderRadius: radius.card, padding: 32, alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: colors.border, ...shadows.soft },
  noActiveIcon: { fontSize: 36, marginBottom: 8 },
  noActiveTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 4 },
  noActiveDesc: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  // Section
  sectionTitle: { ...typography.label, color: colors.textSecondary, marginBottom: 12 },
  // Upcoming card
  upcomingCard: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  ucTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  ucTripId: { ...typography.caption, color: colors.textTertiary },
  assignedPill: { backgroundColor: colors.skyMuted, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  assignedText: { fontSize: 10, fontWeight: '700', color: '#2A6B8A', letterSpacing: 0.5 },
  ucRoute: { ...typography.h3, color: colors.textPrimary, fontSize: 15, marginBottom: 8 },
  ucMeta: { flexDirection: 'row', gap: 14 },
  ucMetaText: { ...typography.caption, color: colors.textSecondary },
});
