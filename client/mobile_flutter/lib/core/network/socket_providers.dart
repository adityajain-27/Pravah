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

  // A disruption's reroute batch finished somewhere in the zone — the
  // disruption feed (map pins) and this device's own trip list (in case
  // one of *its* trips was in that batch) both need a fresh look.
  final disruptionSub = socket.onDisruptionRerouted.listen((_) {
    ref.invalidate(disruptionsListProvider);
    ref.invalidate(myTripsProvider);
  });

  // This device's own active trip specifically got rerouted — trip list
  // refresh covers the driver-home card; TripNavigationScreen listens to
  // the raw stream itself (via socketServiceProvider) so it can react
  // with a live re-route + banner instead of waiting on a provider poll.
  final rerouteSub = socket.onTripRerouted.listen((_) => ref.invalidate(myTripsProvider));

  // Socket.IO's own reconnection can silently miss events emitted during
  // the gap (server doesn't replay missed room broadcasts) — refetch the
  // live-data providers whenever the connection comes back up, as a
  // catch-all for whatever was missed while disconnected.
  final connectionSub = socket.onConnectionChange.listen((up) {
    if (up) {
      ref.invalidate(disruptionsListProvider);
      ref.invalidate(myTripsProvider);
      ref.invalidate(notificationsControllerProvider);
    }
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
    disruptionSub.cancel();
    rerouteSub.cancel();
    connectionSub.cancel();
  });
});