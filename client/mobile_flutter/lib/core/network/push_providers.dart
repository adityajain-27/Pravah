import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/auth/state/auth_controller.dart';
import '../../features/notifications/state/notification_providers.dart';
import '../../features/profile/data/users_repository.dart';
import '../router/app_router.dart';
import '../services/push_notification_service.dart';
import 'socket_providers.dart' show scaffoldMessengerKey;

/// The FCM equivalent of `socketLifecycleProvider` — same shape,
/// deliberately: request a token on login, PATCH it onto the user record
/// (PATCH /users/:id { fcm_token }, already supported server-side —
/// see user.validation.js), keep it fresh across rotations, and turn a
/// foreground push into something the driver/officer actually notices
/// (a SnackBar, since the OS won't draw one itself while the app is
/// frontmost) plus a tap-to-open-Alerts action either way.
///
/// Watched once from PravaahApp, same as the socket provider, so it's
/// alive for the whole session regardless of which screen is showing.
final pushNotificationLifecycleProvider = Provider<void>((ref) {
  Future<void> registerToken(String userId, String token) async {
    try {
      await ref.read(usersRepositoryProvider).updateSelf(userId, fcmToken: token);
    } catch (_) {
      // Best-effort — a failed registration just means this device won't
      // receive pushes until the next successful login/refresh retries it;
      // never worth surfacing as a user-facing error.
    }
  }

  void handleForegroundMessage(RemoteMessage message) {
    final title = message.notification?.title ?? 'PRAVAH';
    final body = message.notification?.body;
    scaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text(body != null ? '$title — $body' : title),
        action: SnackBarAction(
          label: 'View',
          onPressed: () => ref.read(routerProvider).go('/alerts'),
        ),
      ),
    );
    // A push always corresponds to a notification row server-side
    // (dispatch.worker.js writes one before sending) — refresh the list
    // so it's there the moment the driver/officer taps through.
    ref.invalidate(notificationsControllerProvider);
  }

  void handleTap(RemoteMessage message) {
    ref.read(routerProvider).go('/alerts');
  }

  final foregroundSub = PushNotificationService.onForegroundMessage.listen(handleForegroundMessage);
  final tapSub = PushNotificationService.onNotificationTap.listen(handleTap);

  ref.listen(authControllerProvider, (previous, next) async {
    if (next is AuthLoggedIn) {
      try {
        final token = await PushNotificationService.requestPermissionAndGetToken(
          onTokenRefresh: (newToken) => registerToken(next.user.id, newToken),
        );
        if (token != null) await registerToken(next.user.id, token);
      } catch (_) {
        // Firebase not configured yet in this checkout (no
        // google-services.json/GoogleService-Info.plist) — push is
        // inert, not fatal. Everything else in the app works regardless.
      }
    }
  }, fireImmediately: true);

  ref.onDispose(() {
    foregroundSub.cancel();
    tapSub.cancel();
  });
});