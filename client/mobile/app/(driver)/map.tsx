import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import OSMMap, { MapMarker } from '../../src/components/OSMMap';
import { listDisruptions, Disruption } from '../../src/services/disruptionService';
import { getRoute, decodeRouteGeometry } from '../../src/services/routerService';
import { getMyTrips, routeLabel, formatEta, Trip } from '../../src/services/tripService';

type Coord = { lat: number; lon: number };

// Fallback map view when there's no trip to frame — roughly the centre of
// the NER, matching src/constants/mapConstants.ts. Not trip data, just an
// initial camera position.
const NER_CENTER = { lat: 25.5, lon: 93.0, zoom: 7 };

export default function DriverMapScreen() {
  const insets = useSafeAreaInsets();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [rerouteAlert, setRerouteAlert] = useState<Disruption | null>(null);
  const [routeCoords, setRouteCoords] = useState<Coord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const slideAnim = useRef(new Animated.Value(300)).current;

  // The trip drives everything on this screen. Previously origin,
  // destination, the route line, the trip ID ("TR-8812") and the corridor
  // name ("Guwahati → Silchar (NH-27)") were all hardcoded, so the map
  // showed the same journey no matter what was assigned.
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const trips = await getMyTrips();
      const active =
        trips.find((t) => t.status === 'in_transit' || t.status === 'delayed') ??
        trips.find((t) => t.status === 'assigned') ??
        null;
      setTrip(active);
      setError(null);

      const [disruptionRes] = await Promise.all([
        listDisruptions(),
        active ? loadRoute(active) : Promise.resolve(),
      ]);
      setDisruptions(disruptionRes.data);

      const critical = disruptionRes.data.find((d) => d.severity === 'critical');
      if (critical) showRerouteAlert(critical);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not load your trip');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Prefer the route the server already computed and stored on the trip
  // (planned_route_geom, written by deliveries.service.js#createTrip). Only
  // call the router service if that's missing — and if both are
  // unavailable, draw a straight origin→destination line rather than
  // inventing intermediate waypoints, so a missing route looks missing.
  async function loadRoute(t: Trip) {
    const stored = t.planned_route_geom?.coordinates;
    if (stored?.length) {
      setRouteCoords(stored.map(([lng, lat]) => ({ lat, lon: lng })));
      return;
    }
    if (!t.origin || !t.destination) {
      setRouteCoords([]);
      return;
    }
    try {
      const res = await getRoute(t.origin.lat, t.origin.lng, t.destination.lat, t.destination.lng);
      const decoded = res?.routes?.length ? decodeRouteGeometry(res.routes[0]) : [];
      setRouteCoords(
        decoded.length
          ? decoded.map((c) => ({ lat: c.latitude, lon: c.longitude }))
          : [
              { lat: t.origin.lat, lon: t.origin.lng },
              { lat: t.destination.lat, lon: t.destination.lng },
            ],
      );
    } catch {
      setRouteCoords([
        { lat: t.origin.lat, lon: t.origin.lng },
        { lat: t.destination.lat, lon: t.destination.lng },
      ]);
    }
  }

  function showRerouteAlert(d: Disruption) {
    setRerouteAlert(d);
    Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 50 }).start();
  }

  function dismissRerouteAlert() {
    Animated.timing(slideAnim, { toValue: 300, duration: 250, useNativeDriver: true }).start(() => {
      setRerouteAlert(null);
    });
  }

  // Endpoint pins only exist when the trip has real coordinates — no more
  // permanent "Guwahati Depot" / "Silchar Hub" markers. Disruptions without
  // coordinates are dropped instead of being pinned at a default location,
  // which used to place every unplaced disruption on the same spot.
  const markers: MapMarker[] = [
    ...(trip?.origin
      ? [{
          id: 'origin',
          lat: trip.origin.lat,
          lon: trip.origin.lng,
          title: trip.origin_name ?? 'Origin',
          color: colors.green,
        }]
      : []),
    ...(trip?.destination
      ? [{
          id: 'dest',
          lat: trip.destination.lat,
          lon: trip.destination.lng,
          title: trip.destination_name ?? 'Destination',
          color: colors.blue,
        }]
      : []),
    ...disruptions
      .filter((d) => d.latitude != null && d.longitude != null)
      .map((d) => ({
        id: String(d.id),
        lat: d.latitude as number,
        lon: d.longitude as number,
        title: d.title || d.type.toUpperCase(),
        description:
          d.confidence != null
            ? `${d.severity} • Confidence: ${(d.confidence * 100).toFixed(0)}%`
            : d.severity,
        color:
          d.severity === 'critical' ? colors.red : d.severity === 'high' ? colors.orange : colors.blue,
      })),
  ];

  // Frame the trip's origin if there is one, else the region.
  const initial = trip?.origin
    ? { lat: trip.origin.lat, lon: trip.origin.lng, zoom: 9 }
    : NER_CENTER;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.topLabel}>
            {trip ? `${trip.status.replace(/_/g, ' ').toUpperCase()} · TR-${trip.trip_id}` : 'NO ACTIVE TRIP'}
          </Text>
          <Text style={styles.topRoute} numberOfLines={1}>
            {trip ? routeLabel(trip) : 'Nothing assigned to you'}
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={load} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color={colors.charcoal} /> : <Text style={styles.refreshText}>↻</Text>}
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={load}>
            <Text style={styles.errorRetry}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Full map */}
      <View style={styles.mapContainer}>
        <OSMMap
          initialLat={initial.lat}
          initialLon={initial.lon}
          initialZoom={initial.zoom}
          markers={markers}
          routeCoords={routeCoords}
          routeColor={colors.charcoal}
          showUserLocation
        />

        {/* HUD — only fields the API actually returns. The previous version
            showed a fixed 48 KM/H, "12.4 KM TO HAZARD" and "4.2m BRIDGE
            CLR"; none of those are computed anywhere, so distance, ETA and
            cargo (which are) took their place. */}
        {trip && (
          <View style={styles.hud}>
            <View style={styles.hudItem}>
              <Text style={styles.hudValue}>{trip.distance_km ?? '--'}</Text>
              <Text style={styles.hudLabel}>KM TOTAL</Text>
            </View>
            <View style={styles.hudDivider} />
            <View style={styles.hudItem}>
              <Text style={styles.hudValue}>{formatEta(trip)}</Text>
              <Text style={styles.hudLabel}>ETA (P90)</Text>
            </View>
            <View style={styles.hudDivider} />
            <View style={styles.hudItem}>
              <Text style={styles.hudValue}>{trip.vehicle?.reg_no ?? '--'}</Text>
              <Text style={styles.hudLabel}>VEHICLE</Text>
            </View>
          </View>
        )}
      </View>

      {/* Reroute Alert Slide-Up */}
      {rerouteAlert && (
        <Animated.View style={[styles.reroutePanel, { transform: [{ translateY: slideAnim }] }]}>
          <View style={styles.rerouteHandle} />
          <View style={styles.rerouteHeader}>
            <Text style={styles.rerouteIcon}>⚠️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.rerouteTitle}>Disruption Ahead</Text>
              {/* No "+45 min via Umrangso bypass" — there is no reroute
                  engine returning an alternate and its delay, so claiming
                  one would be inventing the number. */}
              <Text style={styles.rerouteDesc}>
                {rerouteAlert.title || rerouteAlert.type.toUpperCase()} — {rerouteAlert.severity} severity
                {rerouteAlert.location_name ? ` near ${rerouteAlert.location_name}` : ''}.
              </Text>
            </View>
          </View>
          <View style={styles.rerouteActions}>
            <TouchableOpacity style={styles.rejectBtn} onPress={dismissRerouteAlert}>
              <Text style={styles.rejectText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 12, gap: 12,
    backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  topLabel: { ...typography.label, color: colors.textTertiary },
  topRoute: { ...typography.h3, color: colors.textPrimary, fontSize: 16 },
  refreshBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  refreshText: { fontSize: 16 },
  mapContainer: { flex: 1, position: 'relative' },
  hud: {
    position: 'absolute', bottom: 16, left: 16, right: 16,
    backgroundColor: 'rgba(28, 28, 30, 0.92)', borderRadius: radius.lg,
    paddingVertical: 12, paddingHorizontal: 18,
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
  },
  hudItem: { alignItems: 'center' },
  hudValue: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  hudLabel: { fontSize: 8.5, fontWeight: '700', color: 'rgba(255,255,255,0.4)', marginTop: 2, letterSpacing: 0.5 },
  hudDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.12)' },
  errorCard: {
    backgroundColor: colors.redMuted,
    borderRadius: radius.md,
    padding: 14,
    marginHorizontal: 20,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: { ...typography.caption, color: colors.red, flex: 1 },
  errorRetry: { ...typography.caption, color: colors.red, fontWeight: '800' },
  // Reroute slide-up
  reroutePanel: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card,
    padding: 24, paddingBottom: 36,
    ...shadows.cardLifted,
  },
  rerouteHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 16 },
  rerouteHeader: { flexDirection: 'row', gap: 14, marginBottom: 18 },
  rerouteIcon: { fontSize: 28 },
  rerouteTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 4 },
  rerouteDesc: { ...typography.body, color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  rerouteActions: { flexDirection: 'row', gap: 12 },
  rejectBtn: { flex: 1, paddingVertical: 14, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  rejectText: { ...typography.pill, color: colors.textSecondary },
});
