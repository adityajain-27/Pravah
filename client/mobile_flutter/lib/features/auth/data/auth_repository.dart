import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import '../../../core/database/app_database.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../shared/models/user.dart';

class UnsupportedRoleException implements Exception {
  final UserRole role;

  const UnsupportedRoleException(this.role);

  @override
  String toString() => '${role.label} accounts aren\'t supported in this app.';
}

class PersonaMismatchException implements Exception {
  final MobilePersona expected;
  final UserRole actual;

  const PersonaMismatchException({
    required this.expected,
    required this.actual,
  });

  @override
  String toString() =>
      'This account is a ${actual.label}, not a ${expected.label}. Switch tabs and try again.';
}

class AuthRepository {
  final _dio = ApiClient.instance.dio;

  Future<AppUser> _finishLogin(
    Map<String, dynamic> data, {
    MobilePersona? expectedPersona,
  }) async {
    final user = AppUser.fromJson(
      data['user'] as Map<String, dynamic>,
    );

    if (!user.role.isMobileRole) {
      throw UnsupportedRoleException(user.role);
    }

    if (expectedPersona != null && !expectedPersona.matches(user.role)) {
      throw PersonaMismatchException(
        expected: expectedPersona,
        actual: user.role,
      );
    }

    // A different person signing in on this phone must not inherit (and send
    // as themselves) the previous person's unsent offline reports/pings.
    await _purgeQueuesIfDifferentUser(user.id);

    await SecureStorage.saveSession(
      accessToken: data['access_token'] as String,
      refreshToken: data['refresh_token'] as String,
      role: user.role.apiValue,
    );
    await SecureStorage.saveUserJson(jsonEncode(data['user']));

    return user;
  }

  Future<void> _purgeQueuesIfDifferentUser(String userId) async {
    try {
      final last = await SecureStorage.lastUserId;
      if (last != null && last != userId) {
        await AppDatabase.instance.clearQueues();
        final dir = await getApplicationDocumentsDirectory();
        final queueDir = Directory(p.join(dir.path, 'queued_reports'));
        if (await queueDir.exists()) await queueDir.delete(recursive: true);
      }
    } catch (_) {}
    await SecureStorage.saveLastUserId(userId);
  }

  /// Last user object saved at login / last successful /auth/me.
  Future<AppUser?> _cachedUser() async {
    try {
      final raw = await SecureStorage.userJson;
      if (raw == null || raw.isEmpty) return null;
      final user = AppUser.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      return user.role.isMobileRole ? user : null;
    } catch (_) {
      return null;
    }
  }

  Future<AppUser> login({
    required String identifier,
    required String password,
    required MobilePersona persona,
  }) {
    return apiCall(() async {
      final res = await _dio.post(
        '/auth/login',
        data: {
          'identifier': identifier,
          'password': password,
        },
      );

      return _finishLogin(
        res.data['data'] as Map<String, dynamic>,
        expectedPersona: persona,
      );
    });
  }

  Future<void> requestOtp(String identifier) {
    return apiCall(() async {
      await _dio.post(
        '/auth/otp/request',
        data: {
          'identifier': identifier,
        },
      );
    });
  }

  Future<AppUser> verifyOtp({
    required String identifier,
    required String otp,
    required MobilePersona persona,
  }) {
    return apiCall(() async {
      final res = await _dio.post(
        '/auth/otp/verify',
        data: {
          'identifier': identifier,
          'otp': otp,
        },
      );

      return _finishLogin(
        res.data['data'] as Map<String, dynamic>,
        expectedPersona: persona,
      );
    });
  }

  Future<void> requestPasswordReset(String identifier) {
    return apiCall(() async {
      await _dio.post(
        '/auth/password/forgot',
        data: {
          'identifier': identifier,
        },
      );
    });
  }

  Future<void> resetPassword({
    required String identifier,
    required String otp,
    required String newPassword,
  }) {
    return apiCall(() async {
      await _dio.post(
        '/auth/password/reset',
        data: {
          'identifier': identifier,
          'otp': otp,
          'new_password': newPassword,
        },
      );
    });
  }

  Future<AppUser?> restoreSession() async {
    final token = await SecureStorage.accessToken;

    // No saved session -> show login screen.
    if (token == null || token.isEmpty) {
      return null;
    }

    try {
      final res = await apiCall(() => _dio.get('/auth/me'));

      final user = AppUser.fromJson(
        res.data['data'] as Map<String, dynamic>,
      );

      // Web/admin accounts must not be allowed into mobile app.
      if (!user.role.isMobileRole) {
        await SecureStorage.clear();
        return null;
      }

      await SecureStorage.saveUserJson(jsonEncode(res.data['data']));
      return user;
    } on ApiException catch (e) {
      // Only wipe the session on a real auth failure.
      if (e.statusCode == 401 || e.statusCode == 403) {
        await SecureStorage.clear();
        return null;
      }
      // Offline / timeout / server down: the tokens are kept AND the user
      // stays signed in using the last known profile. Before, this returned
      // null, which put a field officer with no signal on the login screen
      // (where they cannot sign in either) — locking them out of the very
      // offline reporting the app promises.
      return _cachedUser();
    } catch (_) {
      // Never leave startup stuck on the loading screen.
      return _cachedUser();
    }
  }

  /// Signs out locally FIRST (instant, works offline), then tells the server
  /// in the background. Before, the screen waited on the network call, so a
  /// logout with no signal hung for the full timeout.
  Future<void> logout() async {
    final refreshToken = await SecureStorage.refreshToken;
    final accessToken = await SecureStorage.accessToken;
    await SecureStorage.clear();

    if (refreshToken != null && refreshToken.isNotEmpty) {
      // The interceptor can no longer read a token (we just cleared it), so
      // the access token is passed explicitly. Best effort, short timeouts.
      unawaited(_dio
          .post(
            '/auth/logout',
            data: {'refresh_token': refreshToken},
            options: Options(
              headers: {if (accessToken != null) 'Authorization': 'Bearer $accessToken'},
              sendTimeout: const Duration(seconds: 5),
              receiveTimeout: const Duration(seconds: 5),
            ),
          )
          .then((_) {}, onError: (_) {}));
    }
  }

  /// The local session is always cleared, even if the server call fails —
  /// before, an offline "sign out everywhere" left the tokens on the phone,
  /// so the person reopened the app still signed in.
  Future<void> logoutAllDevices() async {
    try {
      await apiCall(() => _dio.post('/auth/logout-all'));
    } finally {
      await SecureStorage.clear();
    }
  }
}