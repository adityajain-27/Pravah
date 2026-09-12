import React, { useRef, useImperativeHandle, forwardRef } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { WebView } from 'react-native-webview';

export interface MapMarker {
  id: string | number;
  latitude?: number;
  longitude?: number;
  lat?: number;
  lon?: number;
  title?: string;
  description?: string;
  color?: string;
  emoji?: string;
}

export interface MapRoute {
  id?: string;
  coordinates: Array<[number, number] | { latitude: number; longitude: number } | { lat: number; lon: number }>;
  color?: string;
  width?: number;
  selected?: boolean;
}

export interface OSMMapRef {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitBounds: (coords: Array<[number, number] | { latitude: number; longitude: number }>) => void;
}

interface OSMMapProps {
  initialLat?: number;
  initialLon?: number;
  initialZoom?: number;
  center?: { latitude: number; longitude: number };
  zoom?: number;
  markers?: MapMarker[];
  routes?: MapRoute[];
  routeCoords?: Array<{ lat: number; lon: number } | { latitude: number; longitude: number }>;
  routeColor?: string;
  showUserLocation?: boolean;
  onMarkerPress?: (markerId: string) => void;
  style?: any;
}

export const OSMMap = forwardRef<OSMMapRef, OSMMapProps>(function OSMMap(
  {
    initialLat,
    initialLon,
    initialZoom,
    center,
    zoom = 7,
    markers = [],
    routes = [],
    routeCoords,
    routeColor = '#0E9B5E',
    showUserLocation,
    onMarkerPress,
    style,
  },
  ref
) {
  const webViewRef = useRef<WebView>(null);

  const centerLat = center?.latitude ?? initialLat ?? 25.5;
  const centerLon = center?.longitude ?? initialLon ?? 93.0;
  const mapZoom = zoom ?? initialZoom ?? 7;

  useImperativeHandle(ref, () => ({
    flyTo: (lat: number, lng: number, zoomLevel = 12) => {
      const js = `window.mapFlyTo && window.mapFlyTo(${lat}, ${lng}, ${zoomLevel}); true;`;
      if (Platform.OS === 'web') {
        const iframe = document.getElementById('osm-map-iframe') as HTMLIFrameElement;
        iframe?.contentWindow?.postMessage(JSON.stringify({ type: 'FLY_TO', lat, lng, zoom: zoomLevel }), '*');
      } else {
        webViewRef.current?.injectJavaScript(js);
      }
    },
    fitBounds: (coords) => {
      const normalized = coords.map((c) => (Array.isArray(c) ? [c[1], c[0]] : [c.latitude, c.longitude]));
      const js = `window.mapFitBounds && window.mapFitBounds(${JSON.stringify(normalized)}); true;`;
      if (Platform.OS === 'web') {
        const iframe = document.getElementById('osm-map-iframe') as HTMLIFrameElement;
        iframe?.contentWindow?.postMessage(JSON.stringify({ type: 'FIT_BOUNDS', coords: normalized }), '*');
      } else {
        webViewRef.current?.injectJavaScript(js);
      }
    },
  }));

  // Format markers
  const formattedMarkers = markers.map((m) => ({
    id: String(m.id),
    lat: m.latitude ?? m.lat ?? 25.5,
    lng: m.longitude ?? m.lon ?? 93.0,
    title: m.title || '',
    desc: m.description || '',
    color: m.color || '#EF4444',
    emoji: m.emoji || '⚠️',
  }));

  // Format routes
  const combinedRoutes = [...routes];
  if (routeCoords && routeCoords.length > 0) {
    combinedRoutes.push({
      id: 'active-route',
      coordinates: routeCoords as any,
      color: routeColor,
      width: 4,
      selected: true,
    });
  }

  const formattedRoutes = combinedRoutes.map((r, idx) => ({
    id: r.id || `route-${idx}`,
    coords: r.coordinates.map((c: any) => {
      if (Array.isArray(c)) return [c[1], c[0]]; // [lng, lat] -> [lat, lng]
      return [c.latitude ?? c.lat, c.longitude ?? c.lon];
    }),
    color: r.color || '#0E9B5E',
    width: r.width || (r.selected ? 5 : 3),
    opacity: r.selected ? 1.0 : 0.45,
  }));

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; background: #e5e7eb; }
    .custom-pin {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: #ffffff;
      border: 3px solid #EF4444;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
      cursor: pointer;
    }
    .custom-pin-inner {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var bounds = L.latLngBounds(
      [21.5, 88.0], // SouthWest
      [29.5, 97.5]  // NorthEast
    );
    var map = L.map('map', {
      zoomControl: false,
      attributionControl: false,
      maxBounds: bounds,
      maxBoundsViscosity: 1.0,
      minZoom: 6
    }).setView([${centerLat}, ${centerLon}], ${mapZoom});

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    var markersData = ${JSON.stringify(formattedMarkers)};
    var routesData = ${JSON.stringify(formattedRoutes)};

    var markersGroup = L.layerGroup().addTo(map);
    var routesGroup = L.layerGroup().addTo(map);

    function renderMarkers(list) {
      markersGroup.clearLayers();
      list.forEach(function(m) {
        var icon = L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="custom-pin" style="border-color:' + m.color + '"><div class="custom-pin-inner" style="background:' + m.color + '"></div></div>',
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        var marker = L.marker([m.lat, m.lng], { icon: icon }).addTo(markersGroup);
        if (m.title || m.desc) {
          marker.bindPopup('<b>' + m.title + '</b><br/>' + m.desc);
        }
        marker.on('click', function() {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_CLICK', id: m.id }));
          }
        });
      });
    }

    function renderRoutes(list) {
      routesGroup.clearLayers();
      list.forEach(function(r) {
        if (r.coords && r.coords.length > 0) {
          L.polyline(r.coords, {
            color: r.color,
            weight: r.width,
            opacity: r.opacity,
            smoothFactor: 1
          }).addTo(routesGroup);
        }
      });
    }

    renderMarkers(markersData);
    renderRoutes(routesData);

    window.mapFlyTo = function(lat, lng, zoom) {
      map.flyTo([lat, lng], zoom, { duration: 0.8 });
    };

    window.mapFitBounds = function(coords) {
      if (coords && coords.length > 0) {
        var bounds = L.latLngBounds(coords);
        map.fitBounds(bounds, { padding: [40, 40] });
      }
    };

    window.addEventListener('message', function(event) {
      try {
        var data = JSON.parse(event.data);
        if (data.type === 'FLY_TO') {
          map.flyTo([data.lat, data.lng], data.zoom, { duration: 0.8 });
        } else if (data.type === 'FIT_BOUNDS') {
          map.fitBounds(L.latLngBounds(data.coords), { padding: [40, 40] });
        }
      } catch (e) {}
    });
  </script>
</body>
</html>
`;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'MARKER_CLICK' && onMarkerPress) {
        onMarkerPress(data.id);
      }
    } catch (e) {
      console.warn('Map message error:', e);
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, style]}>
        <iframe
          id="osm-map-iframe"
          title="OpenStreetMap"
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none' }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        style={styles.webview}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        onMessage={handleMessage}
        scrollEnabled={false}
      />
    </View>
  );
});

export default OSMMap;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
  },
  webview: {
    flex: 1,
    backgroundColor: '#E5E7EB',
  },
});
