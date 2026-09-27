import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Thin wrapper around flutter_secure_storage — Android Keystore /
/// iOS Keychain backed, so JWTs never sit in plain SharedPreferences or
/// NSUserDefaults. `first_unlock_this_device` keeps tokens unreadable
/// before the phone is unlocked at least once after boot, and off any
/// iCloud/iTunes backup — a stolen backup should never leak a session.
class SecureStorage {
  SecureStorage._();
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  static const _accessKey = 'pravah_access_token';
  static const _refreshKey = 'pravah_refresh_token';
  static const _roleKey = 'pravah_user_role';

  static Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
    required String role,
  }) async {
    await Future.wait([
      _storage.write(key: _accessKey, value: accessToken),
      _storage.write(key: _refreshKey, value: refreshToken),
      _storage.write(key: _roleKey, value: role),
    ]);
  }

  /// Used after a silent refresh — the refresh token only changes when the
  /// server rotates it (every /auth/refresh call), the access token always
  /// does.
  static Future<void> updateTokens({required String accessToken, required String refreshToken}) async {
    await Future.wait([
      _storage.write(key: _accessKey, value: accessToken),
      _storage.write(key: _refreshKey, value: refreshToken),
    ]);
  }

  static Future<String?> get accessToken => _storage.read(key: _accessKey);
  static Future<String?> get refreshToken => _storage.read(key: _refreshKey);
  static Future<String?> get role => _storage.read(key: _roleKey);

  static Future<bool> get hasSession async => (await accessToken) != null;

  static Future<void> clear() async {
    await Future.wait([
      _storage.delete(key: _accessKey),
      _storage.delete(key: _refreshKey),
      _storage.delete(key: _roleKey),
    ]);
  }
}
