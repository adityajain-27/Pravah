import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

/// The server has no "list my own field reports" endpoint for a citizen —
/// GET /field-reports (list) is restricted to officer roles
/// (field-report.routes.js's REPORT_VERIFIERS); a citizen can only look up
/// a *specific* report by id (GET /field-reports/:id has no role/district
/// restriction beyond requireAuth). So "My reports" has to be a client-side
/// memory of which report ids this device submitted, each re-fetched live
/// for its current status. This is plain SharedPreferences, not the offline
/// submit queue (offline_queue.dart) — this list is permanent history, that
/// queue is a transient "hasn't reached the server yet" buffer.
class LocalReportRecord {
  final String clientReportId;
  final int? reportId; // null while still queued offline
  final String typeLabel;
  final String severityLabel;
  final DateTime createdAt;
  final bool queued;

  const LocalReportRecord({
    required this.clientReportId,
    this.reportId,
    required this.typeLabel,
    required this.severityLabel,
    required this.createdAt,
    this.queued = false,
  });

  Map<String, dynamic> toJson() => {
        'client_report_id': clientReportId,
        'report_id': reportId,
        'type_label': typeLabel,
        'severity_label': severityLabel,
        'created_at': createdAt.toIso8601String(),
        'queued': queued,
      };

  factory LocalReportRecord.fromJson(Map<String, dynamic> json) => LocalReportRecord(
        clientReportId: json['client_report_id'] as String,
        reportId: (json['report_id'] as num?)?.toInt(),
        typeLabel: json['type_label'] as String,
        severityLabel: json['severity_label'] as String,
        createdAt: DateTime.tryParse(json['created_at'] as String) ?? DateTime.now(),
        queued: (json['queued'] as bool?) ?? false,
      );

  LocalReportRecord copyWith({int? reportId, bool? queued}) => LocalReportRecord(
        clientReportId: clientReportId,
        reportId: reportId ?? this.reportId,
        typeLabel: typeLabel,
        severityLabel: severityLabel,
        createdAt: createdAt,
        queued: queued ?? this.queued,
      );
}

class MyReportsStore {
  static const _key = 'pravah_my_field_reports_v1';

  Future<List<LocalReportRecord>> all() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => LocalReportRecord.fromJson(e as Map<String, dynamic>)).toList()
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    } catch (_) {
      return [];
    }
  }

  Future<void> add(LocalReportRecord record) async {
    final records = await all();
    records.insert(0, record);
    await _save(records);
  }

  Future<void> updateByClientReportId(String clientReportId, {int? reportId, bool? queued}) async {
    final records = await all();
    final idx = records.indexWhere((r) => r.clientReportId == clientReportId);
    if (idx == -1) return;
    records[idx] = records[idx].copyWith(reportId: reportId, queued: queued);
    await _save(records);
  }

  Future<void> _save(List<LocalReportRecord> records) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode(records.map((r) => r.toJson()).toList()));
  }
}
