import 'dart:io';
import 'package:dio/dio.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/models/field_report.dart';

class PhotoUploadTicket {
  final String key;
  final String uploadUrl;
  const PhotoUploadTicket(this.key, this.uploadUrl);
}

/// POST /field-reports/photo-upload-url + POST /field-reports — matches
/// field-report.validation.js exactly. The photo flow is deliberately
/// two-step: this app never uploads a photo through the API server itself,
/// it PUTs the raw bytes straight to the presigned R2 URL the server hands
/// back, then only ever sends the resulting *key* in submitReportSchema's
/// photo_keys — the server never accepts a client-chosen storage key
/// (storage.client.js#buildPhotoKey is server-generated, keyed off the
/// caller's own user id).
class FieldReportRepository {
  final _api = ApiClient.instance;
  // A bare Dio instance for the presigned PUT — it must NOT carry this
  // app's Authorization/Bearer header (R2 signs the URL itself; an extra
  // auth header can invalidate the signature or just confuses an
  // unrelated origin), and must not go through ApiClient's baseUrl/401
  // interceptor, which is specific to this app's own API.
  final _rawDio = Dio();

  Future<PhotoUploadTicket> requestPhotoUploadUrl(String contentType) {
    return _api.post<PhotoUploadTicket>(
      '/field-reports/photo-upload-url',
      data: {'content_type': contentType},
      parse: (data) => PhotoUploadTicket(data['key'] as String, data['upload_url'] as String),
    );
  }

  Future<void> uploadPhotoBytes({
    required String uploadUrl,
    required File file,
    required String contentType,
  }) async {
    try {
      final bytes = await file.readAsBytes();
      await _rawDio.put(
        uploadUrl,
        data: bytes,
        options: Options(headers: {'Content-Type': contentType}, contentType: contentType),
      );
    } on DioException catch (e) {
      throw ApiException(
        code: 'PHOTO_UPLOAD_FAILED',
        message: 'Could not upload the photo. Check your connection and try again.',
        statusCode: e.response?.statusCode,
      );
    }
  }

  /// Full two-step upload — request the ticket, PUT the bytes, return the
  /// key to attach to the report.
  Future<String> uploadPhoto(File file, {required String contentType}) async {
    final ticket = await requestPhotoUploadUrl(contentType);
    await uploadPhotoBytes(uploadUrl: ticket.uploadUrl, file: file, contentType: contentType);
    return ticket.key;
  }

  Future<FieldReport> submit({
    required String clientReportId,
    required double lon,
    required double lat,
    double? gpsAccuracyM,
    required FieldReportType type,
    required ReportSeverity severity,
    List<String> photoKeys = const [],
    String? note,
    required DateTime capturedAt,
  }) {
    return _api.post<FieldReport>(
      '/field-reports',
      data: {
        'client_report_id': clientReportId,
        'lon': lon,
        'lat': lat,
        if (gpsAccuracyM != null) 'gps_accuracy_m': gpsAccuracyM,
        'type': type.apiValue,
        'severity': severity.apiValue,
        'photo_keys': photoKeys,
        if (note != null && note.isNotEmpty) 'note': note,
        'captured_at': capturedAt.toUtc().toIso8601String(),
      },
      parse: (data) => FieldReport.fromJson(data as Map<String, dynamic>),
    );
  }

  Future<FieldReport> getById(int id) {
    return _api.get<FieldReport>('/field-reports/$id', parse: (data) => FieldReport.fromJson(data as Map<String, dynamic>));
  }
}
