import '../widgets/status_pill.dart';

/// Prisma `DisruptionStatus` enum (schema.prisma) — only 3 values, unlike
/// the 5-value UI status vocabulary in StatusPill (which also covers
/// citizen field-report states). See [DisruptionApiStatusX] below for the
/// real mapping between the two — no invented in-between states.
enum DisruptionApiStatus {
  active,
  monitoring,
  resolved;

  static DisruptionApiStatus fromApi(String value) {
    switch (value) {
      case 'active':
        return DisruptionApiStatus.active;
      case 'monitoring':
        return DisruptionApiStatus.monitoring;
      case 'resolved':
        return DisruptionApiStatus.resolved;
      default:
        throw ArgumentError('Unknown disruption status from API: $value');
    }
  }
}

extension DisruptionApiStatusX on DisruptionApiStatus {
  /// Server confidence (`disruption.confidence`, Decimal 0..1, nullable)
  /// isn't folded in here — "confirmed vs predicted" in the pill widget
  /// was a UI-only distinction on the old sample data; the server only
  /// ever hands back active/monitoring/resolved, so that's what's shown.
  DisruptionStatus get pillStatus {
    switch (this) {
      case DisruptionApiStatus.active:
        return DisruptionStatus.confirmed;
      case DisruptionApiStatus.monitoring:
        return DisruptionStatus.monitoring;
      case DisruptionApiStatus.resolved:
        return DisruptionStatus.resolved;
    }
  }
}

/// One row from GET /disruptions (public, no auth) — the same feed the
/// web landing page's live map reads. `geom` is Point or Polygon GeoJSON
/// (disruptions.geom is `Unsupported("geometry(Geometry, 4326)")` in
/// schema.prisma); this model resolves either to a single lon/lat for
/// pin placement.
class Disruption {
  final int id;
  final String type; // DisruptionOrReportType — see incidents.validation.js
  final String severity; // low|medium|high|critical
  final DisruptionApiStatus status;
  final double? confidence; // 0..1, nullable
  final double? lon;
  final double? lat;
  final DateTime? startedAt;
  final DateTime? expectedClearAt;

  const Disruption({
    required this.id,
    required this.type,
    required this.severity,
    required this.status,
    this.confidence,
    this.lon,
    this.lat,
    this.startedAt,
    this.expectedClearAt,
  });

  factory Disruption.fromJson(Map<String, dynamic> json) {
    double? lon;
    double? lat;
    final geom = json['geom'] as Map<String, dynamic>?;
    if (geom != null) {
      final coords = geom['coordinates'];
      // Point: [lon, lat]. Polygon: [[[lon, lat], ...]] — use the ring's
      // first vertex as a representative pin location.
      if (geom['type'] == 'Point' && coords is List && coords.length == 2) {
        lon = (coords[0] as num).toDouble();
        lat = (coords[1] as num).toDouble();
      } else if (coords is List && coords.isNotEmpty) {
        final ring = coords[0];
        if (ring is List && ring.isNotEmpty) {
          final first = ring[0];
          if (first is List && first.length == 2) {
            lon = (first[0] as num).toDouble();
            lat = (first[1] as num).toDouble();
          }
        }
      }
    }

    return Disruption(
      id: json['disruption_id'] as int,
      type: json['type'] as String,
      severity: json['severity'] as String,
      status: DisruptionApiStatus.fromApi(json['status'] as String),
      confidence: (json['confidence'] as num?)?.toDouble(),
      lon: lon,
      lat: lat,
      startedAt: json['started_at'] != null ? DateTime.tryParse(json['started_at'] as String) : null,
      expectedClearAt:
          json['expected_clear_at'] != null ? DateTime.tryParse(json['expected_clear_at'] as String) : null,
    );
  }

  String get typeLabel => type
      .split('_')
      .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
      .join(' ');
}
