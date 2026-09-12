import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import OSMMap, { MapMarker } from '../../src/components/OSMMap';
import { listDisruptions, Disruption } from '../../src/services/disruptionService';
import { getRoute, decodeRouteGeometry } from '../../src/services/routerService';

const { width } = Dimensions.get('window');

export default function DriverMapScreen() {
  const insets = useSafeAreaInsets();
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [rerouteAlert, setRerouteAlert] = useState<Disruption | null>(null);
  const [routeCoords, setRouteCoords] = useState<{lat: number, lon: number}[]>([]);
  const slideAnim = useRef(new Animated.Value(300)).current;

  useEffect(() => { 
    loadDisruptions(); 
    loadRoute();
  }, []);

  async function loadRoute() {
    try {
      const res = await getRoute(26.1445, 91.7362, 24.8333, 92.7789);
      if (res && res.routes && res.routes.length > 0) {
        const decoded = decodeRouteGeometry(res.routes[0]);
        setRouteCoords(decoded.map(c => ({ lat: c.latitude, lon: c.longitude })));
      } else {
        setRouteCoords([
          { lat: 26.1445, lon: 91.7362 },
          { lat: 25.9, lon: 92.2 },
          { lat: 25.748, lon: 93.172 },
          { lat: 25.17, lon: 93.01 },
          { lat: 24.8333, lon: 92.7789 },
        ]);
      }
    } catch (e) {
      console.warn('Failed to load OSRM route:', e);
    }
  }

  async function loadDisruptions() {
    const res = await listDisruptions();
    setDisruptions(res.data);
    // Simulate: if any critical disruption on route, show reroute alert
    const critical = res.data.find((d) => d.severity === 'critical');
    if (critical) {
      setTimeout(() => showRerouteAlert(critical), 2000);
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

  const markers: MapMarker[] = [
    { id: 'origin', lat: 26.1445, lon: 91.7362, title: 'Guwahati Depot', color: colors.green },
    { id: 'dest', lat: 24.8333, lon: 92.7789, title: 'Silchar Hub', color: colors.blue },
    ...disruptions.map((d) => ({
      id: String(d.id),
      lat: d.latitude ?? d.lat ?? 25.17,
      lon: d.longitude ?? d.lng ?? 93.01,
      title: d.title || d.type.toUpperCase(),
      description: `${d.severity} • Confidence: ${((d.confidence ?? 0.85) * 100).toFixed(0)}%`,
      color: d.severity === 'critical' ? colors.red : d.severity === 'high' ? colors.orange : colors.blue,
    })),
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.topLabel}>ACTIVE TRIP TR-8812</Text>
          <Text style={styles.topRoute}>Guwahati → Silchar (NH-27)</Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={loadDisruptions}>
          <Text style={styles.refreshText}>↻</Text>
        </TouchableOpacity>
      </View>

      {/* Full map */}
      <View style={styles.mapContainer}>
        <OSMMap
          initialLat={25.5}
          initialLon={93.0}
          initialZoom={8}
          markers={markers}
          routeCoords={routeCoords}
          routeColor={colors.charcoal}
          showUserLocation
        />

        {/* HUD overlay */}
        <View style={styles.hud}>
          <View style={styles.hudItem}>
            <Text style={styles.hudValue}>48</Text>
            <Text style={styles.hudLabel}>KM/H</Text>
          </View>
          <View style={styles.hudDivider} />
          <View style={styles.hudItem}>
            <Text style={[styles.hudValue, { color: colors.red }]}>12.4</Text>
            <Text style={styles.hudLabel}>KM TO HAZARD</Text>
          </View>
          <View style={styles.hudDivider} />
          <View style={styles.hudItem}>
            <Text style={[styles.hudValue, { color: colors.green }]}>4.2m</Text>
            <Text style={styles.hudLabel}>BRIDGE CLR</Text>
          </View>
        </View>
      </View>

      {/* Reroute Alert Slide-Up */}
      {rerouteAlert && (
        <Animated.View style={[styles.reroutePanel, { transform: [{ translateY: slideAnim }] }]}>
          <View style={styles.rerouteHandle} />
          <View style={styles.rerouteHeader}>
            <Text style={styles.rerouteIcon}>⚠️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.rerouteTitle}>Disruption Ahead</Text>
              <Text style={styles.rerouteDesc}>
                {rerouteAlert.title || rerouteAlert.type.toUpperCase()} — {rerouteAlert.severity} severity.
                AI suggests alternate via Umrangso bypass (+45 min).
              </Text>
            </View>
          </View>
          <View style={styles.rerouteActions}>
            <TouchableOpacity style={styles.rejectBtn} onPress={dismissRerouteAlert}>
              <Text style={styles.rejectText}>Dismiss</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.acceptBtn} onPress={dismissRerouteAlert}>
              <Text style={styles.acceptText}>Accept Reroute →</Text>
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
    paddingHorizontal: 20, paddingVertical: 12,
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
  acceptBtn: { flex: 2, paddingVertical: 14, borderRadius: radius.md, backgroundColor: colors.charcoal, alignItems: 'center', ...shadows.button },
  acceptText: { ...typography.pill, color: colors.textOnDark },
});
