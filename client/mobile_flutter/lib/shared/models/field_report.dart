/// Matches field-report.validation.js#REPORT_TYPES exactly — the only
/// values POST /field-reports accepts (a narrower set than the full
/// DisruptionOrReportType enum on the Disruption model itself).
enum FieldReportType {
  landslide,
  flood,
  roadDamage,
  bridgeDamage,
  congestion;

  static FieldReportType fromApi(String value) {
    switch (value) {
      case 'flood':
        return FieldReportType.flood;
      case 'road_damage':
        return FieldReportType.roadDamage;
      case 'bridge_damage':
        return FieldReportType.bridgeDamage;
      case 'congestion':
        return FieldReportType.congestion;
      default:
        return FieldReportType.landslide;
    }
  }

  String get apiValue {
    switch (this) {
      case FieldReportType.roadDamage:
        return 'road_damage';
      case FieldReportType.bridgeDamage:
        return 'bridge_damage';
      case FieldReportType.congestion:
        return 'congestion';
      case FieldReportType.flood:
        return 'flood';
      case FieldReportType.landslide:
        return 'landslide';
    }
  }

  String get label {
    switch (this) {
      case FieldReportType.landslide:
        return 'Landslide';
      case FieldReportType.flood:
        return 'Flood';
      case FieldReportType.roadDamage:
        return 'Road damage';
      case FieldReportType.bridgeDamage:
        return 'Bridge damage';
      case FieldReportType.congestion:
        return 'Congestion';
    }
  }
}

/// Matches field-report.validation.js#SEVERITIES.
enum ReportSeverity {
  low,
  medium,
  high,
  critical;

  static ReportSeverity fromApi(String? value) {
    switch (value) {
      case 'medium':
        return ReportSeverity.medium;
      case 'high':
        return ReportSeverity.high;
      case 'critical':
        return ReportSeverity.critical;
      default:
        return ReportSeverity.low;
    }
  }

  String get apiValue => name;

  String get label {
    switch (this) {
      case ReportSeverity.low:
        return 'Low';
      case ReportSeverity.medium:
        return 'Medium';
      case ReportSeverity.high:
        return 'High';
      case ReportSeverity.critical:
        return 'Critical';
    }
  }
}

/// Matches field-report.validation.js#REPORT_STATUSES /
/// schema.prisma#FieldReportStatus.
enum FieldReportStatus {
  pending,
  confirmed,
  rejected;

  static FieldReportStatus fromApi(String? value) {
    switch (value) {
      case 'confirmed':
        return FieldReportStatus.confirmed;
      case 'rejected':
        return FieldReportStatus.rejected;
      default:
        return FieldReportStatus.pending;
    }
  }

  String get label {
    switch (this) {
      case FieldReportStatus.pending:
        return 'Pending review';
      case FieldReportStatus.confirmed:
        return 'Confirmed';
      case FieldReportStatus.rejected:
        return 'Rejected';
    }
  }
}

/// Matches field-report.service.js#present's shaped response — geom
/// flattened to lon/lat.
class FieldReport {
  final int id;
  final String clientReportId;
  final String? reporterId;
  final double? lon;
  final double? lat;
  final String? snappedSegmentId;
  final double? gpsAccuracyM;
  final double? snapDistanceM;
  final FieldReportType type;
  final ReportSeverity severity;
  final String? incidentType; // AI-inferred label, set later by the ML pipeline
  final List<String> photoKeys;
  final DateTime capturedAt;
  final FieldReportStatus status;
  final DateTime createdAt;
  final String? note; // client-side only — accepted on submit, not echoed back by present()

  const FieldReport({
    required this.id,
    required this.clientReportId,
    this.reporterId,
    this.lon,
    this.lat,
    this.snappedSegmentId,
    this.gpsAccuracyM,
    this.snapDistanceM,
    required this.type,
    required this.severity,
    this.incidentType,
    this.photoKeys = const [],
    required this.capturedAt,
    required this.status,
    required this.createdAt,
    this.note,
  });

  factory FieldReport.fromJson(Map<String, dynamic> json) {
    return FieldReport(
      id: (json['report_id'] as num).toInt(),
      clientReportId: json['client_report_id'] as String,
      reporterId: json['reporter_id'] as String?,
      lon: (json['lon'] as num?)?.toDouble(),
      lat: (json['lat'] as num?)?.toDouble(),
      snappedSegmentId: json['snapped_segment_id']?.toString(),
      gpsAccuracyM: (json['gps_accuracy_m'] as num?)?.toDouble(),
      snapDistanceM: (json['snap_distance_m'] as num?)?.toDouble(),
      type: FieldReportType.fromApi(json['type'] as String? ?? 'landslide'),
      severity: ReportSeverity.fromApi(json['severity'] as String?),
      incidentType: json['incident_type'] as String?,
      photoKeys: (json['photo_keys'] as List?)?.cast<String>() ?? const [],
      capturedAt: DateTime.tryParse(json['captured_at']?.toString() ?? '') ?? DateTime.now(),
      status: FieldReportStatus.fromApi(json['status'] as String?),
      createdAt: DateTime.tryParse(json['created_at']?.toString() ?? '') ?? DateTime.now(),
    );
  }
}
