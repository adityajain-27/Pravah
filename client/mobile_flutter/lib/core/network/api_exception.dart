import 'dart:io';

import 'package:dio/dio.dart';

/// Every error the server sends back is `{ ok: false, error: { code,
/// message, details? } }` — see shared/errors/app.error.js and
/// middleware/error.middleware.js. This turns that (or a raw network
/// failure) into one typed shape the UI can switch on, instead of poking
/// at DioException internals in every screen.
class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final Object? details;

  const ApiException({required this.code, required this.message, this.statusCode, this.details});

  factory ApiException.fromDioError(DioException e) {
    final data = e.response?.data;
    if (data is Map && data['error'] is Map) {
      final error = data['error'] as Map;
      return ApiException(
        code: (error['code'] as String?) ?? 'UNKNOWN',
        message: (error['message'] as String?) ?? 'Something went wrong',
        statusCode: e.response?.statusCode,
        details: error['details'],
      );
    }
    if (e.error is SocketException) {
      return const ApiException(code: 'OFFLINE', message: 'No connection to the server.');
    }
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const ApiException(code: 'TIMEOUT', message: 'The connection timed out. Try again.');
      case DioExceptionType.connectionError:
        return const ApiException(code: 'OFFLINE', message: 'No connection to the server.');
      default:
        final status = e.response?.statusCode;
        return ApiException(
          code: 'UNKNOWN',
          message: status != null
              ? 'Server error (HTTP $status). Please try again.'
              : (e.message ?? 'Something went wrong'),
          statusCode: status,
        );
    }
  }

  bool get isAuthError => statusCode == 401;

  @override
  String toString() => message;
}
