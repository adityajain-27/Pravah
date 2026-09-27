import 'dart:io';

import 'package:dio/dio.dart';
import '../../../core/network/api_client.dart';
import '../../../shared/models/field_report.dart';

/// Mirrors field-report.controller.js/service.js's two-step photo flow
/// exactly: (1) POST /field-reports/photo-upload-url returns a
/// server-generated object key + a presigned R2 PUT url — the key is
/// never client-supplied, so a caller can't overwrite someone else's
/// photo or craft a path-traversal key; (2) the phone PUTs the raw bytes
/// straight to R2 (not through this API); (3) the returned key goes into
/// `photo_keys` on the actual POST /field-reports submit.
class FieldReportsRepository {
  final _dio = ApiClient.instance.dio;

  Future<String> uploadPhoto(File file, {required String contentType}) {
    return apiCall(() async {
      final urlRes = await _dio.post('/field-reports/photo-upload-url', data: {
        'content_type': contentType,
      });
      final data = urlRes.data['data'] as Map<String, dynamic>;
      final key = data['key'] as String;
      final uploadUrl = data['upload_url'] as String;

      // Direct-to-storage PUT, not through the API base URL/auth header —
      // presigned URLs authorize themselves.
      final bytes = await file.readAsBytes();
      final plainDio = Dio();
      await plainDio.put(
        uploadUrl,
        data: bytes,
        options: Options(headers: {'Content-Type': contentType}),
      );
      return key;
    });
  }

  /// `captured_at` is the device capture time, sanity-clamped server-side
  /// to within the last 7 days / next 1 hour (field-report.validation.js)
  /// — always pass the real moment of capture, not a server-arrival time.
  Future<({FieldReport report, bool wasDuplicate})> submit({
    required String clientReportId,
    required double lon,
    required double lat,
    required String type,
    required String severity,
    required DateTime capturedAt,
    double? gpsAccuracyM,
    List<String> photoKeys = const [],
    String? note,
  }) {
    return apiCall(() async {
      final res = await _dio.post('/field-reports', data: {
        'client_report_id': clientReportId,
        'lon': lon,
        'lat': lat,
        if (gpsAccuracyM != null) 'gps_accuracy_m': gpsAccuracyM,
        'type': type,
        'severity': severity,
        'photo_keys': photoKeys,
        if (note != null && note.isNotEmpty) 'note': note,
        'captured_at': capturedAt.toUtc().toIso8601String(),
      });
      return (
        report: FieldReport.fromJson(res.data['data'] as Map<String, dynamic>),
        // 200 = idempotent retry of an existing client_report_id, 201 = new.
        wasDuplicate: res.statusCode == 200,
      );
    });
  }

  Future<FieldReport> getById(int id) {
    return apiCall(() async {
      final res = await _dio.get('/field-reports/$id');
      return FieldReport.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }

  /// requireRole(REPORT_VERIFIERS) server-side — admin/state_officer/
  /// district_officer only. A driver calling this gets a 403; this app
  /// only calls it from the Field Officer verification queue.
  Future<({List<FieldReport> reports, int total, bool hasNext})> list({
    int page = 1,
    int limit = 20,
    String? status,
    String? type,
  }) {
    return apiCall(() async {
      final res = await _dio.get('/field-reports', queryParameters: {
        'page': page,
        'limit': limit,
        if (status != null) 'status': status,
        if (type != null) 'type': type,
      });
      final data = res.data['data'] as List;
      final meta = res.data['meta'] as Map<String, dynamic>;
      return (
        reports: data.map((e) => FieldReport.fromJson(e as Map<String, dynamic>)).toList(),
        total: meta['total'] as int,
        hasNext: meta['hasNext'] as bool,
      );
    });
  }

  /// Moves the reporter's Beta-distribution reliability prior
  /// server-side — this is the one action that does, so it's the
  /// centerpiece of the Field Officer's verification queue.
  Future<FieldReport> updateStatus(int id, String status) {
    return apiCall(() async {
      final res = await _dio.patch('/field-reports/$id/status', data: {'status': status});
      return FieldReport.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }
}
