import 'dart:async';

import 'package:dio/dio.dart';
import '../config/env.dart';
import '../storage/secure_storage.dart';
import 'api_exception.dart';

/// Single Dio instance for every /api/v1 call. Attaches the access token,
/// and on a 401 tries exactly one silent refresh before giving up.
///
/// Security notes:
/// - Env.apiBaseUrl is asserted https:// (or an explicit localhost dev
///   override) below — a plaintext base URL would send the bearer token
///   over the wire in the clear on every request.
/// - Concurrent 401s (e.g. three widgets each fire a request right as the
///   access token expires) share one in-flight refresh via `_refreshLock`
///   instead of each racing the rotating refresh token — losing that race
///   is exactly what auth.service.js#refresh's reuse-detection treats as
///   theft, which would log the user out for no real reason.
/// - Nothing here ever logs the token values themselves (no
///   LogInterceptor with request/response body dumps wired in) —
///   see README for how to turn on verbose logging locally if needed.
enum _RefreshResult { ok, rejected, offline }
class ApiClient {
  ApiClient._internal() {
    assert(
      Env.apiBaseUrl.startsWith('https://') || Env.apiBaseUrl.contains('localhost') || Env.apiBaseUrl.contains('127.0.0.1'),
      'Refusing to send auth tokens over a non-HTTPS API_BASE_URL',
    );

    _dio = Dio(
      BaseOptions(
        baseUrl: Env.apiBaseUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 12),
        headers: {'Content-Type': 'application/json'},
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await SecureStorage.accessToken;
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final path = error.requestOptions.path;
          final skipRefresh = path.endsWith('/auth/login') ||
              path.endsWith('/auth/refresh') ||
              path.endsWith('/auth/logout') ||
              path.contains('/auth/otp') ||
              path.contains('/auth/password');
          final alreadyRetried = error.requestOptions.extra['retried'] == true;

          if (error.response?.statusCode == 401 && !skipRefresh && !alreadyRetried) {
            final result = await _tryRefresh();
            if (result == _RefreshResult.ok) {
              try {
                return handler.resolve(await _retry(error.requestOptions));
              } on DioException catch (retryError) {
                return handler.next(retryError);
              }
            }
            if (result == _RefreshResult.rejected) {
              await SecureStorage.clear();
              _onSessionExpired?.call();
            }
            // offline: token rakho, bas ye request fail hone do
          }
          handler.next(error);
        },
      ),
    );
  }

  static final ApiClient instance = ApiClient._internal();
  late final Dio _dio;

  /// Set by AuthController so a forced logout (refresh token dead/reused)
  /// updates app state instead of just failing the one in-flight request.
  void Function()? _onSessionExpired;
  set onSessionExpired(void Function() cb) => _onSessionExpired = cb;

  /// Set by the socket lifecycle wiring (see socket_providers.dart) so a
  /// silent token refresh also reconnects the live socket with the new
  /// token — see SocketService's class doc for why that's the safe way
  /// to keep it fresh rather than trusting an in-flight socket's auth data.
  void Function(String accessToken)? _onTokenRefreshed;
  set onTokenRefreshed(void Function(String accessToken) cb) => _onTokenRefreshed = cb;

  Dio get dio => _dio;

  Completer<_RefreshResult>? _refreshLock;

  Future<_RefreshResult> _tryRefresh() {
    final existing = _refreshLock;
    if (existing != null) return existing.future;

    final lock = Completer<_RefreshResult>();
    _refreshLock = lock;
    _doRefresh()
        .then(lock.complete)
        .catchError((_) => lock.complete(_RefreshResult.offline))
        .whenComplete(() => _refreshLock = null);
    return lock.future;
  }

  Future<_RefreshResult> _doRefresh() async {
    final refreshToken = await SecureStorage.refreshToken;
    if (refreshToken == null) return _RefreshResult.rejected;
    try {
      final res = await Dio(BaseOptions(
        baseUrl: Env.apiBaseUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 12),
      )).post('/auth/refresh', data: {'refresh_token': refreshToken});
      final data = res.data['data'] as Map<String, dynamic>;
      final newAccessToken = data['access_token'] as String;
      await SecureStorage.updateTokens(
        accessToken: newAccessToken,
        refreshToken: data['refresh_token'] as String? ?? refreshToken,
      );
      _onTokenRefreshed?.call(newAccessToken);
      return _RefreshResult.ok;
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      return (code == 401 || code == 403) ? _RefreshResult.rejected : _RefreshResult.offline;
    } catch (_) {
      return _RefreshResult.offline;
    }
  }

  Future<Response<dynamic>> _retry(RequestOptions requestOptions) async {
    final token = await SecureStorage.accessToken;
    final options = Options(
      method: requestOptions.method,
      headers: {...requestOptions.headers, 'Authorization': 'Bearer $token'},
      extra: {...requestOptions.extra, 'retried': true},
    );
    return _dio.request<dynamic>(
      requestOptions.path,
      data: requestOptions.data,
      queryParameters: requestOptions.queryParameters,
      options: options,
    );
  }
}

/// Every repository call should go through this instead of touching Dio
/// directly, so a raw DioException never leaks into UI code — it always
/// arrives as an [ApiException] with the server's real code/message.
Future<T> apiCall<T>(Future<T> Function() request) async {
  try {
    return await request();
  } on DioException catch (e) {
    throw ApiException.fromDioError(e);
  }
}
