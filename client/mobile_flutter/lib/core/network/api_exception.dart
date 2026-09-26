import 'package:dio/dio.dart';

/// Reshapes the server's `{ ok:false, error:{ code, message, details } }`
/// envelope (server/src/shared/errors/app.error.js /
/// middleware/error.middleware.js) into something screens can switch on by
/// `code` and show `message` for, instead of every call site parsing
/// DioException.response?.data by hand.
class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final dynamic details;

  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.details,
  });

  /// True for the specific case the UI usually needs to special-case:
  /// no network / server unreachable, vs. a real error response.
  bool get isNetworkError => statusCode == null;

  factory ApiException.fromDioException(DioException e) {
    final data = e.response?.data;
    if (data is Map && data['error'] is Map) {
      final err = data['error'] as Map;
      return ApiException(
        code: (err['code'] as String?) ?? 'UNKNOWN',
        message: (err['message'] as String?) ?? 'Something went wrong',
        statusCode: e.response?.statusCode,
        details: err['details'],
      );
    }

    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const ApiException(
          code: 'TIMEOUT',
          message: 'The connection timed out. Check your network and try again.',
        );
      case DioExceptionType.connectionError:
        return const ApiException(
          code: 'NO_CONNECTION',
          message: 'No connection to the server. Your work will sync once you\'re back online.',
        );
      default:
        return ApiException(
          code: 'UNKNOWN',
          message: e.message ?? 'Something went wrong',
          statusCode: e.response?.statusCode,
        );
    }
  }

  @override
  String toString() => 'ApiException($code): $message';
}

/// Unwraps the server's `{ ok:true, data, meta? }` envelope.
class Envelope<T> {
  final T data;
  final Map<String, dynamic>? meta;
  const Envelope(this.data, this.meta);

  factory Envelope.fromResponse(
    Map<String, dynamic> json,
    T Function(dynamic) fromData,
  ) {
    return Envelope(fromData(json['data']), json['meta'] as Map<String, dynamic>?);
  }
}
