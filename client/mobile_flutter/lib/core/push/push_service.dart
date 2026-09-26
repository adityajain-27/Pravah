import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import '../network/api_client.dart';

/// Push registration is best-effort by design: this scaffold ships without
/// a Firebase project wired in (no google-services.json /
/// GoogleService-Info.plist committed — those are environment-specific and
/// must never be hardcoded into a shared codebase). Every call here is
/// wrapped so a missing/misconfigured Firebase project degrades to
/// "no push, everything else still works" instead of crashing app boot.
///
/// When it does succeed, the FCM token is pushed to the one place the
/// server reads it from: PATCH /users/:id { fcm_token } — the exact route
/// server/src/routes/index.js calls out as the real device-registration
/// path (both existing clients call it right after login).
class PushService {
  PushService._();
  static bool _initialized = false;

  static Future<void> init() async {
    if (_initialized) return;
    try {
      await Firebase.initializeApp();
      _initialized = true;
    } catch (_) {
      // No Firebase config bundled for this build — push is simply off.
      return;
    }
  }

  /// Call once right after login/session-restore, with the now-authenticated
  /// ApiClient available to PATCH the token up.
  static Future<void> registerTokenForUser(String userId) async {
    if (!_initialized) return;
    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      final token = await messaging.getToken();
      if (token == null) return;

      await ApiClient.instance.patch<void>(
        '/users/$userId',
        data: {'fcm_token': token},
        parse: (_) {},
      );

      // Keep the server in sync if FCM rotates the token later (app
      // reinstall, token refresh) — same PATCH, fired whenever it changes.
      FirebaseMessaging.instance.onTokenRefresh.listen((newToken) {
        ApiClient.instance.patch<void>(
          '/users/$userId',
          data: {'fcm_token': newToken},
          parse: (_) {},
        ).catchError((_) {});
      });
    } catch (_) {
      // Best-effort — a failed push registration must never block login.
    }
  }
}
