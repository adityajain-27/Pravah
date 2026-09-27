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

    if (expectedPersona != null &&
        !expectedPersona.matches(user.role)) {
      throw PersonaMismatchException(
        expected: expectedPersona,
        actual: user.role,
      );
    }

    await SecureStorage.saveSession(
      accessToken: data['access_token'] as String,
      refreshToken: data['refresh_token'] as String,
      role: user.role.apiValue,
    );

    return user;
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
      // IMPORTANT:
      // Wrap the request inside apiCall() so DioException
      // gets converted into ApiException.
      final res = await apiCall(
        () => _dio.get('/auth/me'),
      );

      final user = AppUser.fromJson(
        res.data['data'] as Map<String, dynamic>,
      );

      // Web/admin accounts must not be allowed into mobile app.
      if (!user.role.isMobileRole) {
        await SecureStorage.clear();
        return null;
      }

      return user;
    } on ApiException {
      // Invalid/expired access token or any API failure.
      // Clear the stale session and continue to login screen.
      await SecureStorage.clear();
      return null;
    } catch (_) {
      // Extra safety so startup can NEVER remain stuck
      // on the loading screen because of an unexpected error.
      await SecureStorage.clear();
      return null;
    }
  }

  Future<void> logout() async {
    final refreshToken = await SecureStorage.refreshToken;

    try {
      if (refreshToken != null && refreshToken.isNotEmpty) {
        await _dio.post(
          '/auth/logout',
          data: {
            'refresh_token': refreshToken,
          },
        );
      }
    } catch (_) {
      // Even if API logout fails, clear local session.
    }

    await SecureStorage.clear();
  }

  Future<void> logoutAllDevices() {
    return apiCall(() async {
      await _dio.post('/auth/logout-all');
      await SecureStorage.clear();
    });
  }
}