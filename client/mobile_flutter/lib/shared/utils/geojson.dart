import 'package:latlong2/latlong.dart';

/// Every geometry column in the backend (Prisma `Unsupported("geometry...")`
/// columns) crosses the API boundary as plain GeoJSON, via ST_AsGeoJSON —
/// see e.g. incidents.service.js#present, deliveries.service.js#present.
/// These helpers turn that GeoJSON back into latlong2 types flutter_map
/// understands. GeoJSON coordinate order is always [lon, lat] — every
/// helper below respects that, never [lat, lon].
class GeoJson {
  GeoJson._();

  static LatLng? point(dynamic geojson) {
    if (geojson is! Map) return null;
    if (geojson['type'] != 'Point') return null;
    final coords = geojson['coordinates'];
    if (coords is! List || coords.length < 2) return null;
    return LatLng((coords[1] as num).toDouble(), (coords[0] as num).toDouble());
  }

  static List<LatLng> lineString(dynamic geojson) {
    if (geojson is! Map) return const [];
    if (geojson['type'] != 'LineString') return const [];
    final coords = geojson['coordinates'];
    if (coords is! List) return const [];
    return coords
        .whereType<List>()
        .where((c) => c.length >= 2)
        .map((c) => LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble()))
        .toList();
  }

  /// Disruption geometry is `Unsupported("geometry(Geometry, 4326)")` —
  /// genuinely mixed: usually a Point, sometimes a Polygon (buffer-reroute
  /// disruptions — see incidents.validation.js#createDisruptionSchema's
  /// buffer_km). For map-pin purposes a Polygon's centroid (mean of its
  /// outer ring) is close enough; the pin is a marker, not the true buffer.
  static LatLng? anyGeometryToPoint(dynamic geojson) {
    if (geojson is! Map) return null;
    switch (geojson['type']) {
      case 'Point':
        return point(geojson);
      case 'Polygon':
        final rings = geojson['coordinates'];
        if (rings is! List || rings.isEmpty) return null;
        final outer = rings.first;
        if (outer is! List || outer.isEmpty) return null;
        double lonSum = 0, latSum = 0;
        int n = 0;
        for (final c in outer) {
          if (c is List && c.length >= 2) {
            lonSum += (c[0] as num).toDouble();
            latSum += (c[1] as num).toDouble();
            n++;
          }
        }
        if (n == 0) return null;
        return LatLng(latSum / n, lonSum / n);
      case 'LineString':
        final pts = lineString(geojson);
        return pts.isEmpty ? null : pts[pts.length ~/ 2];
      default:
        return null;
    }
  }
}
