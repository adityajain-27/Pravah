/// Prisma `FieldReportStatus` enum — the 3 values field-report.validation.js
/// actually allows.
enum FieldReportStatus {
  pending,
  confirmed,
  rejected;

  static FieldReportStatus fromApi(String value) {
    switch (value) {
      case 'pending':
        return FieldReportStatus.pending;
      case 'confirmed':
        return FieldReportStatus.confirmed;
      case 'rejected':
        return FieldReportStatus.rejected;
      default:
        throw ArgumentError('Unknown field report status from API: $value');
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

/// Report types field-report.validation.js's REPORT_TYPES accepts on
/// submit. Kept as plain strings (not an enum with a fixed switch) for the
/// picker so the UI list and the wire value are always the exact same
/// source of truth.
const kFieldReportTypes = <String>[
  'landslide',
  'flood',
  'road_damage',
  'bridge_damage',
  'congestion',
];

/// Local asset photo representing each report type, for the image-card
/// picker on the report screen — purely a visual aid, the wire value
/// sent to the server is still the plain string from kFieldReportTypes.
String fieldReportTypeImage(String raw) => switch (raw) {
      'landslide' => 'assets/images/card-landslide.jpg',
      'flood' => 'assets/images/card-flood.jpg',
      'road_damage' => 'assets/images/card-roaddamage.jpg',
      'bridge_damage' => 'assets/images/card-bridge.jpg',
      'congestion' => 'assets/images/feature-fleet.jpg',
      _ => 'assets/images/feature-hairpin.jpg',
    };

const kFieldReportSeverities = <String>['low', 'medium', 'high', 'critical'];

String fieldReportTypeLabel(String raw) => raw
    .split('_')
    .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
    .join(' ');

/// One row from GET /field-reports or the response to POST /field-reports
/// — shaped exactly like field-report.service.js#present's output
/// (geom flattened to lon/lat, everything else a plain column).
class FieldReport {
  final int id;
  final String clientReportId;
  final String? reporterId;
  final String type;
  final String severity;
  final FieldReportStatus status;
  final double? lon;
  final double? lat;
  final double? gpsAccuracyM;
  final String? snappedSegmentId;
  final double? snapDistanceM;
  final String? note;
  final List<String> photoKeys;
  final DateTime capturedAt;
  final DateTime? createdAt;

  const FieldReport({
    required this.id,
    required this.clientReportId,
    required this.type,
    required this.severity,
    required this.status,
    required this.capturedAt,
    this.reporterId,
    this.lon,
    this.lat,
    this.gpsAccuracyM,
    this.snappedSegmentId,
    this.snapDistanceM,
    this.note,
    this.photoKeys = const [],
    this.createdAt,
  });

  factory FieldReport.fromJson(Map<String, dynamic> json) {
    return FieldReport(
      id: json['report_id'] as int,
      clientReportId: json['client_report_id'] as String,
      reporterId: json['reporter_id'] as String?,
      type: json['type'] as String,
      severity: json['severity'] as String,
      status: FieldReportStatus.fromApi(json['status'] as String),
      lon: (json['lon'] as num?)?.toDouble(),
      lat: (json['lat'] as num?)?.toDouble(),
      gpsAccuracyM: (json['gps_accuracy_m'] as num?)?.toDouble(),
      snappedSegmentId: json['snapped_segment_id'] as String?,
      snapDistanceM: (json['snap_distance_m'] as num?)?.toDouble(),
      note: json['note'] as String?,
      photoKeys: (json['photo_keys'] as List?)?.cast<String>() ?? const [],
      capturedAt: DateTime.parse(json['captured_at'] as String),
      createdAt: json['created_at'] != null ? DateTime.tryParse(json['created_at'] as String) : null,
    );
  }
}
