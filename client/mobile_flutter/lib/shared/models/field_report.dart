/// Prisma `FieldReportStatus` enum — the 3 values field-report.validation.js
/// actually allows. The server's field_reports table no longer has a
/// `status` column, so a missing/unknown value falls back to `pending`
/// instead of crashing the list.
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
      case 'pending':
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
  'other',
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
  final String? reviewNote;
  final DateTime? reviewedAt;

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
    this.reviewNote,
    this.reviewedAt,
  });

  factory FieldReport.fromJson(Map<String, dynamic> json) {
    return FieldReport(
      id: (json['report_id'] as num).toInt(),
      clientReportId: (json['client_report_id'] as String?) ?? '',
      reporterId: json['reporter_id'] as String?,
      type: (json['type'] as String?) ?? 'unknown',
      severity: (json['severity'] as String?) ?? 'low',
      status: FieldReportStatus.fromApi(json['status'] as String?),
      lon: (json['lon'] as num?)?.toDouble(),
      lat: (json['lat'] as num?)?.toDouble(),
      gpsAccuracyM: (json['gps_accuracy_m'] as num?)?.toDouble(),
      snappedSegmentId: json['snapped_segment_id'] as String?,
      snapDistanceM: (json['snap_distance_m'] as num?)?.toDouble(),
      // The server now sends `description`; older rows/responses use `note`.
      note: (json['note'] as String?) ?? (json['description'] as String?),
      photoKeys: (json['photo_keys'] as List?)?.whereType<String>().toList() ?? const [],
      capturedAt: DateTime.tryParse((json['captured_at'] as String?) ?? '') ?? DateTime.now(),
      createdAt: json['created_at'] != null ? DateTime.tryParse(json['created_at'] as String) : null,
      reviewNote: json['review_note'] as String?,
      reviewedAt: json['reviewed_at'] != null ? DateTime.tryParse(json['reviewed_at'] as String) : null,
    );
  }
}