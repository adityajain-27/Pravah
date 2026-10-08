import 'dart:io';

import 'package:dio/dio.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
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
      // A bare Dio() has NO timeouts, so a weak network used to hang forever.
      final plainDio = Dio(BaseOptions(
        connectTimeout: const Duration(seconds: 15),
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 30),
      ));
      try {
        await plainDio.put(
          uploadUrl,
          data: bytes,
          options: Options(headers: {'Content-Type': contentType}),
        );
      } on DioException catch (e) {
        if (e.response != null) {
          // Storage answered and said no (signature/CORS/expired) — a real
          // error, not a network problem. Show it.
          throw ApiException(
            code: 'PHOTO_UPLOAD_FAILED',
            message: 'Photo upload was rejected by storage (HTTP ${e.response!.statusCode}).',
            statusCode: e.response!.statusCode,
          );
        }
        rethrow;
      }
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
      final res = await _dio.post(
        '/field-reports',
        // The server can take a while (ML processing) before it answers.
        options: Options(
          sendTimeout: const Duration(seconds: 45),
          receiveTimeout: const Duration(seconds: 45),
        ),
        data: {
          'client_report_id': clientReportId,
          'lon': lon,
          'lat': lat,
          if (gpsAccuracyM != null) 'gps_accuracy_m': gpsAccuracyM,
          'type': type,
          'severity': severity,
          'photo_keys': photoKeys,
          if (note != null && note.isNotEmpty) 'note': note,
          'captured_at': capturedAt.toUtc().toIso8601String(),
        },
      );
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
  /// district_officer only. A driver calling this gets a 403.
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

  /// Reports submitted by the logged-in user (any role) — GET /field-reports/mine.
  ///
  /// If the server build doesn't have /mine yet (old deploy: the request is
  /// swallowed by `/:id` and answered 400 "Validation failed" or 404), fall
  /// back to the general list filtered by reporter. If even that is not
  /// allowed for this role, throw HISTORY_UNAVAILABLE so the UI can show a
  /// calm message instead of a raw server error.
  Future<({List<FieldReport> reports, int total, bool hasNext})> mine({
    int page = 1,
    int limit = 50,
    String? userId,
  }) async {
    try {
      return await apiCall(() async {
        final res = await _dio.get('/field-reports/mine', queryParameters: {'page': page, 'limit': limit});
        final data = res.data['data'] as List;
        final meta = res.data['meta'] as Map<String, dynamic>;
        return (
          reports: data.map((e) => FieldReport.fromJson(e as Map<String, dynamic>)).toList(),
          total: meta['total'] as int,
          hasNext: meta['hasNext'] as bool,
        );
      });
    } on ApiException catch (e) {
      final routeMissing = e.statusCode == 404 || e.code == 'BAD_REQUEST' || e.code == 'VALIDATION_ERROR';
      if (!routeMissing || userId == null) rethrow;
      try {
        final all = <FieldReport>[];
        for (var p = 1; p <= 5; p++) {
          final r = await list(page: p, limit: 100);
          all.addAll(r.reports.where((x) => x.reporterId == userId));
          if (!r.hasNext) break;
        }
        return (reports: all, total: all.length, hasNext: false);
      } on ApiException catch (inner) {
        if (inner.isAuthError) rethrow;
        throw const ApiException(
          code: 'HISTORY_UNAVAILABLE',
          message: 'Report history is not available from the server yet.',
        );
      }
    }
  }

  /// Moves the reporter's Beta-distribution reliability prior
  /// server-side — this is the one action that does.
  Future<FieldReport> updateStatus(int id, String status) {
    return apiCall(() async {
      final res = await _dio.patch('/field-reports/$id/status', data: {'status': status});
      return FieldReport.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }
}
