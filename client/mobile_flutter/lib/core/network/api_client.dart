import 'package:dio/dio.dart';
import '../config/env.dart';
import '../storage/secure_storage.dart';
import 'api_exception.dart';

/// Single Dio instance for every /api/v1 call. Attaches the access token,
/// and on a 401 (excluding calls to /auth/* themselves — a failed login
/// attempt is not a token problem) tries exactly one silent refresh before
/// giving up and clearing the session. Mirrors server/src/modules/auth's
/// rotating-refresh-token contract: POST /auth/refresh returns a new
/// {access_token, refresh_token} pair every time, and the old refresh
/// token is now dead (rotation, not reuse) — so the new pair must be
/// persisted immediately or the next refresh fails.
class ApiClient {
  ApiClient._internal() {
    _dio = Dio(
      BaseOptions(
        baseUrl: Env.apiBaseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 15),
        sendTimeout: const Duration(seconds: 30), // photo-upload-url + submit can be slower on weak signal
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
          final isAuthCall = error.requestOptions.path.contains('/auth/');
          if (error.response?.statusCode == 401 && !isAuthCall) {
            final refreshed = await _tryRefresh();
            if (refreshed) {
              try {
                final retried = await _retry(error.requestOptions);
                return handler.resolve(retried);
              } on DioException catch (retryError) {
                return handler.next(retryError);
              }
            }
            await SecureStorage.clear();
            _onSessionExpired?.call();
          }
          handler.next(error);
        },
      ),
    );
  }

  static final ApiClient instance = ApiClient._internal();
  late final Dio _dio;

  Dio get dio => _dio;

  /// Set once by the auth layer so a dead session (refresh failed) can push
  /// the router back to /login instead of every screen silently failing.
  void Function()? _onSessionExpired;
  void onSessionExpired(void Function() callback) => _onSessionExpired = callback;

  bool _refreshing = false;
  Future<bool>? _refreshFuture;

  /// Concurrent 401s (e.g. two widgets fetching at once) must not each fire
  /// their own /auth/refresh — the server's refresh-token rotation revokes
  /// the OLD token the instant one refresh succeeds, so a second concurrent
  /// refresh call using that same (now-dead) token would look like reuse
  /// and nuke every session (auth.service.js#refresh's reuse-detection).
  /// Coalescing into one in-flight future avoids that entirely.
  Future<bool> _tryRefresh() {
    if (_refreshing) return _refreshFuture!;
    _refreshing = true;
    _refreshFuture = _doRefresh().whenComplete(() => _refreshing = false);
    return _refreshFuture!;
  }

  Future<bool> _doRefresh() async {
    final refreshToken = await SecureStorage.refreshToken;
    if (refreshToken == null) return false;
    try {
      final res = await Dio(BaseOptions(baseUrl: Env.apiBaseUrl)).post(
        '/auth/refresh',
        data: {'refresh_token': refreshToken},
      );
      final data = res.data['data'] as Map<String, dynamic>;
      await SecureStorage.updateTokens(
        accessToken: data['access_token'] as String,
        refreshToken: (data['refresh_token'] as String?) ?? refreshToken,
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<Response<dynamic>> _retry(RequestOptions requestOptions) async {
    final token = await SecureStorage.accessToken;
    final options = Options(
      method: requestOptions.method,
      headers: {...requestOptions.headers, 'Authorization': 'Bearer $token'},
      responseType: requestOptions.responseType,
    );
    return _dio.request<dynamic>(
      requestOptions.path,
      data: requestOptions.data,
      queryParameters: requestOptions.queryParameters,
      options: options,
    );
  }

  // ---- typed helpers -------------------------------------------------
  // Every screen goes through these rather than touching `dio` directly,
  // so every failure surfaces as one consistent ApiException type instead
  // of each repository re-parsing DioException by hand.

  Future<T> get<T>(
    String path, {
    Map<String, dynamic>? query,
    required T Function(dynamic data) parse,
  }) => _wrap(() async {
        final res = await _dio.get(path, queryParameters: query);
        return parse(res.data['data']);
      });

  /// Same as [get] but also returns the `meta` block (pagination), for
  /// list endpoints (paginated() on the server side).
  Future<Envelope<T>> getPaginated<T>(
    String path, {
    Map<String, dynamic>? query,
    required T Function(dynamic data) parse,
  }) => _wrap(() async {
        final res = await _dio.get(path, queryParameters: query);
        return Envelope<T>.fromResponse(res.data as Map<String, dynamic>, parse);
      });

  Future<T> post<T>(
    String path, {
    Object? data,
    required T Function(dynamic data) parse,
  }) => _wrap(() async {
        final res = await _dio.post(path, data: data);
        return parse(res.data['data']);
      });

  Future<T> patch<T>(
    String path, {
    Object? data,
    required T Function(dynamic data) parse,
  }) => _wrap(() async {
        final res = await _dio.patch(path, data: data);
        return parse(res.data['data']);
      });

  Future<T> _wrap<T>(Future<T> Function() run) async {
    try {
      return await run();
    } on DioException catch (e) {
      throw ApiException.fromDioException(e);
    }
  }
}
