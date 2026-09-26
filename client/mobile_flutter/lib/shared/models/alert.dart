import 'package:latlong2/latlong.dart';
import '../utils/geojson.dart';

/// Matches alerts.validation.js#ALERT_TYPES / schema.prisma#AlertType.
enum AlertKind {
  blockedRoad,
  highRisk,
  delay,
  districtCutoff;

  static AlertKind fromApi(String? value) {
    switch (value) {
      case 'high_risk':
        return AlertKind.highRisk;
      case 'delay':
        return AlertKind.delay;
      case 'district_cutoff':
        return AlertKind.districtCutoff;
      default:
        return AlertKind.blockedRoad;
    }
  }

  String get label {
    switch (this) {
      case AlertKind.blockedRoad:
        return 'Blocked road';
      case AlertKind.highRisk:
        return 'High risk';
      case AlertKind.delay:
        return 'Delay';
      case AlertKind.districtCutoff:
        return 'District cut off';
    }
  }
}

/// Matches alerts.validation.js#ALERT_SEVERITIES / schema.prisma#AlertSeverity.
enum AlertSeverity {
  info,
  warning,
  critical,
  emergency;

  static AlertSeverity fromApi(String? value) {
    switch (value) {
      case 'warning':
        return AlertSeverity.warning;
      case 'critical':
        return AlertSeverity.critical;
      case 'emergency':
        return AlertSeverity.emergency;
      default:
        return AlertSeverity.info;
    }
  }

  String get label {
    switch (this) {
      case AlertSeverity.info:
        return 'Info';
      case AlertSeverity.warning:
        return 'Warning';
      case AlertSeverity.critical:
        return 'Critical';
      case AlertSeverity.emergency:
        return 'Emergency';
    }
  }
}

/// A row from GET /alerts (alerts.repository.js's raw-SQL SELECT_COLUMNS) —
/// every authenticated role can read this, drivers and field officers
/// included (alerts.routes.js).
class AppAlert {
  final int id;
  final AlertKind type;
  final AlertSeverity severity;
  final int? disruptionId;
  final int? tripId;
  final int? zoneId;
  final LatLng? position;
  final DateTime createdAt;

  const AppAlert({
    required this.id,
    required this.type,
    required this.severity,
    this.disruptionId,
    this.tripId,
    this.zoneId,
    this.position,
    required this.createdAt,
  });

  factory AppAlert.fromJson(Map<String, dynamic> json) {
    return AppAlert(
      id: (json['alert_id'] as num).toInt(),
      type: AlertKind.fromApi(json['type'] as String?),
      severity: AlertSeverity.fromApi(json['severity'] as String?),
      disruptionId: (json['disruption_id'] as num?)?.toInt(),
      tripId: (json['trip_id'] as num?)?.toInt(),
      zoneId: (json['zone_id'] as num?)?.toInt(),
      position: GeoJson.anyGeometryToPoint(json['geom']),
      createdAt: DateTime.tryParse(json['created_at']?.toString() ?? '') ?? DateTime.now(),
    );
  }
}
