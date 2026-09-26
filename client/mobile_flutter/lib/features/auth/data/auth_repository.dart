import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/secure_storage.dart';
import '../../../shared/models/user.dart';

/// Result of login/register/otp-verify — the raw token pair plus the user,
/// so the caller can enforce the mobile role-gate before ever persisting
/// tokens (see auth_controller.dart).
class AuthResult {
  final String accessToken;
  final String refreshToken;
  final AppUser user;
  const AuthResult(this.accessToken, this.refreshToken, this.user);

  factory AuthResult.fromLoginData(Map<String, dynamic> data) => AuthResult(
        data['access_token'] as String,
        data['refresh_token'] as String,
        AppUser.fromJson(data['user'] as Map<String, dynamic>),
      );
}

/// Talks to POST/GET /auth/* exactly as auth.routes.js defines them.
class AuthRepository {
  final _api = ApiClient.instance;

  Future<AuthResult> login({required String identifier, required String password}) {
    return _api.post<AuthResult>(
      '/auth/login',
      data: {'identifier': identifier, 'password': password},
      parse: (data) => AuthResult.fromLoginData(data as Map<String, dynamic>),
    );
  }

  /// Self-registration always lands as role="citizen" server-side
  /// (auth.validation.js's comment: "no role field... forced to citizen").
  /// This is exactly the Field Officer signup path — there's no separate
  /// endpoint, and no way to self-register as a driver (driver accounts are
  /// admin-provisioned from the Command Center).
  Future<AuthResult> register({
    required String name,
    String? phone,
    String? email,
    required String password,
    PreferredLanguage preferredLanguage = PreferredLanguage.en,
    int? districtId,
  }) {
    return _api.post<AuthResult>(
      '/auth/register',
      data: {
        'name': name,
        if (phone != null && phone.isNotEmpty) 'phone': phone,
        if (email != null && email.isNotEmpty) 'email': email,
        'password': password,
        'preferred_language': preferredLanguage.apiValue,
        if (districtId != null) 'district_id': districtId,
      },
      parse: (data) => AuthResult.fromLoginData(data as Map<String, dynamic>),
    );
  }

  Future<void> requestOtp(String identifier) {
    return _api.post<void>('/auth/otp/request', data: {'identifier': identifier}, parse: (_) {});
  }

  Future<AuthResult> verifyOtp({required String identifier, required String otp}) {
    return _api.post<AuthResult>(
      '/auth/otp/verify',
      data: {'identifier': identifier, 'otp': otp},
      parse: (data) => AuthResult.fromLoginData(data as Map<String, dynamic>),
    );
  }

  Future<void> forgotPassword(String identifier) {
    return _api.post<void>('/auth/password/forgot', data: {'identifier': identifier}, parse: (_) {});
  }

  Future<void> resetPassword({
    required String identifier,
    required String otp,
    required String newPassword,
  }) {
    return _api.post<void>(
      '/auth/password/reset',
      data: {'identifier': identifier, 'otp': otp, 'new_password': newPassword},
      parse: (_) {},
    );
  }

  Future<AppUser> me() {
    return _api.get<AppUser>('/auth/me', parse: (data) => AppUser.fromJson(data as Map<String, dynamic>));
  }

  Future<void> logout() async {
    final refreshToken = await SecureStorage.refreshToken;
    if (refreshToken == null) return;
    try {
      await _api.post<void>('/auth/logout', data: {'refresh_token': refreshToken}, parse: (_) {});
    } on ApiException {
      // Best-effort — local session is cleared by the caller regardless,
      // so a dead/expired refresh token here must never block logout.
    }
  }

  Future<void> logoutAllDevices() async {
    await _api.post<void>('/auth/logout-all', parse: (_) {});
  }
}
