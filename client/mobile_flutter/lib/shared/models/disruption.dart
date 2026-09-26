import 'package:latlong2/latlong.dart';
import '../utils/geojson.dart';

/// Matches schema.prisma's DisruptionOrReportType enum in full — broader
/// than FieldReportType, since disruptions also come from ML/weather/
/// government-alert ingestion (road_blockage, traffic_disruption, other),
/// not only from a citizen's field report.
enum DisruptionType {
  landslide,
  flood,
  roadDamage,
  bridgeDamage,
  congestion,
  roadBlockage,
  trafficDisruption,
  other;

  static DisruptionType fromApi(String? value) {
    switch (value) {
      case 'flood':
        return DisruptionType.flood;
      case 'road_damage':
        return DisruptionType.roadDamage;
      case 'bridge_damage':
        return DisruptionType.bridgeDamage;
      case 'congestion':
        return DisruptionType.congestion;
      case 'road_blockage':
        return DisruptionType.roadBlockage;
      case 'traffic_disruption':
        return DisruptionType.trafficDisruption;
      case 'other':
        return DisruptionType.other;
      default:
        return DisruptionType.landslide;
    }
  }

  String get label {
    switch (this) {
      case DisruptionType.landslide:
        return 'Landslide';
      case DisruptionType.flood:
        return 'Flood';
      case DisruptionType.roadDamage:
        return 'Road damage';
      case DisruptionType.bridgeDamage:
        return 'Bridge damage';
      case DisruptionType.congestion:
        return 'Congestion';
      case DisruptionType.roadBlockage:
        return 'Road blockage';
      case DisruptionType.trafficDisruption:
        return 'Traffic disruption';
      case DisruptionType.other:
        return 'Other';
    }
  }
}

/// Matches schema.prisma's Severity enum — "unknown" is a real value here
/// (pipeline cold-start / no evidence yet), not a parse fallback.
enum DisruptionSeverity {
  unknown,
  low,
  medium,
  high,
  critical;

  static DisruptionSeverity fromApi(String? value) {
    switch (value) {
      case 'low':
        return DisruptionSeverity.low;
      case 'medium':
        return DisruptionSeverity.medium;
      case 'high':
        return DisruptionSeverity.high;
      case 'critical':
        return DisruptionSeverity.critical;
      default:
        return DisruptionSeverity.unknown;
    }
  }

  String get label {
    switch (this) {
      case DisruptionSeverity.unknown:
        return 'Unverified';
      case DisruptionSeverity.low:
        return 'Low';
      case DisruptionSeverity.medium:
        return 'Medium';
      case DisruptionSeverity.high:
        return 'High';
      case DisruptionSeverity.critical:
        return 'Critical';
    }
  }
}

/// Matches schema.prisma's DisruptionStatus enum.
enum DisruptionLifecycle {
  active,
  monitoring,
  resolved;

  static DisruptionLifecycle fromApi(String? value) {
    switch (value) {
      case 'monitoring':
        return DisruptionLifecycle.monitoring;
      case 'resolved':
        return DisruptionLifecycle.resolved;
      default:
        return DisruptionLifecycle.active;
    }
  }

  String get label {
    switch (this) {
      case DisruptionLifecycle.active:
        return 'Active';
      case DisruptionLifecycle.monitoring:
        return 'Monitoring';
      case DisruptionLifecycle.resolved:
        return 'Resolved';
    }
  }
}

/// Matches incidents.service.js#present's shaped GET /disruptions row —
/// public, no-auth endpoint (incidents.routes.js), the same one the web
/// landing page's live map reads.
class Disruption {
  final int id;
  final DisruptionType type;
  final DisruptionSeverity severity;
  final DisruptionLifecycle status;
  final LatLng? position; // centroid, for Point or Polygon geometry alike
  final int? zoneId;
  final String? sourceRef;
  final double? confidence; // 0..1 fused trust score
  final Map<String, dynamic>? confidenceBreakdown; // e.g. {authority:.85, reliability:.88, recency:.99, corroboration:1.0}
  final List<String> affectedSegmentIds;
  final DateTime? startedAt;
  final DateTime? expectedClearAt;
  final DateTime? resolvedAt;

  const Disruption({
    required this.id,
    required this.type,
    required this.severity,
    required this.status,
    this.position,
    this.zoneId,
    this.sourceRef,
    this.confidence,
    this.confidenceBreakdown,
    this.affectedSegmentIds = const [],
    this.startedAt,
    this.expectedClearAt,
    this.resolvedAt,
  });

  factory Disruption.fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(dynamic v) => v == null ? null : DateTime.tryParse(v.toString());
    return Disruption(
      id: (json['disruption_id'] as num).toInt(),
      type: DisruptionType.fromApi(json['type'] as String?),
      severity: DisruptionSeverity.fromApi(json['severity'] as String?),
      status: DisruptionLifecycle.fromApi(json['status'] as String?),
      position: GeoJson.anyGeometryToPoint(json['geom']),
      zoneId: (json['zone_id'] as num?)?.toInt(),
      sourceRef: json['source_ref'] as String?,
      confidence: (json['confidence'] as num?)?.toDouble(),
      confidenceBreakdown: json['confidence_breakdown'] is Map
          ? Map<String, dynamic>.from(json['confidence_breakdown'] as Map)
          : null,
      affectedSegmentIds: (json['affected_segment_ids'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      startedAt: parseDate(json['started_at']),
      expectedClearAt: parseDate(json['expected_clear_at']),
      resolvedAt: parseDate(json['resolved_at']),
    );
  }
}
