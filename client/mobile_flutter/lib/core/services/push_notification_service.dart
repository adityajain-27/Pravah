import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

/// Runs in its own isolate on Android when a data/notification message
/// arrives while the app is fully backgrounded/terminated — no
/// BuildContext, no widget tree, no access to anything set up in
/// main()/app.dart exists here. `@pragma('vm:entry-point')` is required
/// so Flutter's background isolate can find this top-level function by
/// name after a release build's tree-shaking.
///
/// There's nothing else to do here for a plain notification-payload
/// message: the OS already draws the system-tray notification for those
/// without any app code running. This handler only matters for
/// data-only ("silent") pushes, which this backend doesn't currently
/// send (dispatch.worker.js always includes a title/body) — kept as a
/// real, working hook for the day it does, rather than left unregistered.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
}

/// Wraps firebase_messaging so the rest of the app talks to plain Dart
/// streams instead of the plugin's static API directly. Deliberately has
/// no knowledge of Riverpod, go_router, or the notifications feature —
/// `core/network/push_providers.dart` is where this gets wired into app
/// state; this class is just the platform boundary.
class PushNotificationService {
  PushNotificationService._();

  static bool _listenersBound = false;

  static final _foregroundController = StreamController<RemoteMessage>.broadcast();
  static final _tapController = StreamController<RemoteMessage>.broadcast();

  /// A push that arrived while the app was open and in the foreground —
  /// the one case where the OS does *not* auto-draw a system
  /// notification, so the app has to represent it itself (see
  /// `push_providers.dart`'s SnackBar).
  static Stream<RemoteMessage> get onForegroundMessage => _foregroundController.stream;

  /// The user tapped a notification (from background or a cold start)
  /// and it opened straight into the app.
  static Stream<RemoteMessage> get onNotificationTap => _tapController.stream;

  /// Call once, before `runApp` — registers the background handler and
  /// initializes the Firebase app. Requires `google-services.json`
  /// (Android) / `GoogleService-Info.plist` (iOS) to already be dropped
  /// into the native projects; see SETUP.md. Safe to call even before
  /// those exist — it just throws, which main.dart catches so a
  /// from-scratch checkout still runs (with push silently inert) instead
  /// of crashing on first launch.
  static Future<void> initializeFirebase() async {
    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
  }

  /// On logout: invalidate this device's FCM token so the previous account
  /// stops receiving its notifications on this phone. A fresh token is
  /// issued on the next login. Best effort.
  static Future<void> unregister() async {
    try {
      await FirebaseMessaging.instance.deleteToken().timeout(const Duration(seconds: 4));
    } catch (_) {}
  }

  /// Call after login (and again after every token refresh) — requests
  /// notification permission, binds the foreground/tap listeners exactly
  /// once per app session, and returns the current device token so the
  /// caller can PATCH it onto the user record.
  static Future<String?> requestPermissionAndGetToken({
    required void Function(String token) onTokenRefresh,
  }) async {
    final messaging = FirebaseMessaging.instance;

    if (!_listenersBound) {
      _listenersBound = true;
      FirebaseMessaging.onMessage.listen(_foregroundController.add);
      FirebaseMessaging.onMessageOpenedApp.listen(_tapController.add);
      messaging.onTokenRefresh.listen(onTokenRefresh);

      // A notification that launched the app from a cold start (tapped
      // while fully terminated) doesn't fire onMessageOpenedApp — it has
      // to be picked up explicitly once, here.
      final initial = await messaging.getInitialMessage();
      if (initial != null) _tapController.add(initial);
    }

    final settings = await messaging.requestPermission(alert: true, badge: true, sound: true);
    final granted = settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
    if (!granted) return null;

    return messaging.getToken();
  }
}