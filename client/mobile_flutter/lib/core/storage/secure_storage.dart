import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Thin wrapper around flutter_secure_storage — keystore/keychain backed,
/// so JWTs never sit in plain SharedPreferences. This is the only place in
/// the app allowed to touch raw tokens.
class SecureStorage {
  SecureStorage._();
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  static const _accessKey = 'pravah_access_token';
  static const _refreshKey = 'pravah_refresh_token';
  static const _roleKey = 'pravah_user_role';
  static const _userIdKey = 'pravah_user_id';

  static Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
    required String role,
    required String userId,
  }) async {
    await Future.wait([
      _storage.write(key: _accessKey, value: accessToken),
      _storage.write(key: _refreshKey, value: refreshToken),
      _storage.write(key: _roleKey, value: role),
      _storage.write(key: _userIdKey, value: userId),
    ]);
  }

  /// Called after a silent token refresh — only the pair changes, role and
  /// user id stay put.
  static Future<void> updateTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await Future.wait([
      _storage.write(key: _accessKey, value: accessToken),
      _storage.write(key: _refreshKey, value: refreshToken),
    ]);
  }

  static Future<String?> get accessToken => _storage.read(key: _accessKey);
  static Future<String?> get refreshToken => _storage.read(key: _refreshKey);
  static Future<String?> get role => _storage.read(key: _roleKey);
  static Future<String?> get userId => _storage.read(key: _userIdKey);

  static Future<void> clear() async {
    await Future.wait([
      _storage.delete(key: _accessKey),
      _storage.delete(key: _refreshKey),
      _storage.delete(key: _roleKey),
      _storage.delete(key: _userIdKey),
    ]);
  }
}
