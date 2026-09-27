import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Appearance preferences (theme mode + accent colour) are per-device, not
/// per-account like `preferredLanguage` (which lives on the User row and is
/// synced via GET/PATCH /users/me) — so these live in on-device storage
/// instead of going through UsersRepository. Reuses flutter_secure_storage
/// (already a dependency for the auth tokens) rather than adding a new
/// shared_preferences package for two small strings.
class AppPrefsStorage {
  AppPrefsStorage._();

  static const _storage = FlutterSecureStorage();

  static const _themeModeKey = 'pravah_theme_mode';
  static const _accentKey = 'pravah_accent';

  static Future<void> saveThemeMode(String mode) =>
      _storage.write(
        key: _themeModeKey,
        value: mode,
      );

  static Future<String?> get themeMode =>
      _storage.read(key: _themeModeKey);

  static Future<void> saveAccent(String accent) =>
      _storage.write(
        key: _accentKey,
        value: accent,
      );

  static Future<String?> get accent =>
      _storage.read(key: _accentKey);
}