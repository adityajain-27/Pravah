import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/auth/state/auth_controller.dart';
import '../../features/map/state/disruption_providers.dart';
import '../../features/notifications/state/notification_providers.dart';
import '../../features/trips/state/trip_providers.dart';
import '../storage/secure_storage.dart';
import 'api_client.dart';
import 'socket_client.dart';

/// One socket for the whole app session.
final socketServiceProvider = Provider<SocketService>((ref) {
  final service = SocketService();
  ref.onDispose(service.dispose);
  return service;
});

/// A global messenger key so a background provider (no BuildContext) can
/// still show a SnackBar for a live event — set as
/// MaterialApp.router(scaffoldMessengerKey: ...) in app.dart.
final scaffoldMessengerKey = GlobalKey<ScaffoldMessengerState>();

/// The actual lifecycle wiring: connects the socket when auth becomes
/// AuthLoggedIn, disconnects on logout, hooks ApiClient's silent-refresh
/// callback to reconnect with a fresh token, and turns each live event
/// into the right provider invalidation (plus a toast for the ones a
/// person should actually notice). Watched once from PravaahApp so it's
/// alive for the whole app session regardless of which screen is showing.
final socketLifecycleProvider = Provider<void>((ref) {
  final socket = ref.watch(socketServiceProvider);

  ApiClient.instance.onTokenRefreshed = socket.reconnectWithFreshToken;

  final tripSub = socket.onTripAssigned.listen((payload) {
    ref.invalidate(myTripsProvider);
    final destination = payload['destination_name'] as String?;
    scaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(content: Text(destination != null ? 'New trip assigned — to $destination' : 'New trip assigned')),
    );
  });

  final alertSub = socket.onAlertNew.listen((_) {
    // Server payload is the full Alert row, but this app already has a
    // typed path for both things an alert implies — a fresh disruption
    // feed and (once the dispatch worker fans it out) a new
    // notification — so it refetches through those rather than parsing
    // the alert object twice in two different shapes.
    ref.invalidate(disruptionsListProvider);
    ref.invalidate(notificationsControllerProvider);
  });

  final notificationSub = socket.onNotificationNew.listen((_) {
    // Payload is deliberately minimal ({notification_id, alert_id} —
    // see dispatch.worker.js) — refetching is the only correct move,
    // not an attempt to reconstruct a full NotificationItem from it.
    ref.invalidate(notificationsControllerProvider);
  });

  ref.listen(authControllerProvider, (previous, next) async {
    if (next is AuthLoggedIn) {
      final token = await SecureStorage.accessToken;
      if (token != null) socket.connect(token);
    } else if (next is AuthLoggedOut) {
      socket.disconnect();
    }
  }, fireImmediately: true);

  ref.onDispose(() {
    tripSub.cancel();
    alertSub.cancel();
    notificationSub.cancel();
  });
});
