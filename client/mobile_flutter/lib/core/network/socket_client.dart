import 'dart:async';

import 'package:socket_io_client/socket_io_client.dart' as sio;
import '../config/env.dart';

/// Real Socket.IO client against the same Express server's
/// integrations/websocket (server/src/integrations/websocket/ws.server.js)
/// that client/web/lib/socket.ts and client/mobile/src/services/socket.ts
/// talk to. Auth is a JWT in the handshake, not a cookie — ws.server.js
/// reads socket.handshake.auth.token only.
///
/// Server-side rooms (auto-joined on connect, based on the JWT):
///   user:<user_id>   — direct messages: "trip:assigned", "notification:new"
///   zone:<zone_id>   — district-scoped broadcast: "alert:new"
///   statewide        — admin/state_officer only (not a role this app serves)
/// trip:<trip_id> is opt-in via "trip:join", for "gps:update" — not used by
/// this app; a driver doesn't need to watch their own live position echoed
/// back, and this app has no fleet-dashboard screen that would.
///
/// Token-freshness note: client/web/lib/socket.ts's own comments document
/// a real bug class here — Socket.IO's JS client accepts `auth` as either
/// a static object *or* a function re-invoked on every (re)connect
/// attempt, and the web client had to switch to the function form because
/// a static token captured once goes stale after ACCESS_TOKEN_TTL (15 min)
/// and every reconnect after that (wifi drop, backgrounded app) replays
/// the dead token and never recovers. Whether this Dart port's `setAuth`
/// supports the function form the same way isn't something I could verify
/// without pub.dev access in my build sandbox, so rather than gamble on
/// that, `reconnectWithFreshToken()` below sidesteps it entirely: it's
/// called explicitly whenever ApiClient completes a silent token refresh
/// (see main.dart wiring) and on app resume, fully tearing down and
/// recreating the socket with whatever token is current at that moment —
/// guaranteed correct regardless of what the auth option does internally.
class SocketService {
  sio.Socket? _socket;
  String? _lastToken;

  final _tripAssignedController = StreamController<Map<String, dynamic>>.broadcast();
  final _alertNewController = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationNewController = StreamController<Map<String, dynamic>>.broadcast();
  final _tripReroutedController = StreamController<Map<String, dynamic>>.broadcast();
  final _disruptionReroutedController = StreamController<Map<String, dynamic>>.broadcast();
  final _connectionController = StreamController<bool>.broadcast();

  Stream<Map<String, dynamic>> get onTripAssigned => _tripAssignedController.stream;
  Stream<Map<String, dynamic>> get onAlertNew => _alertNewController.stream;
  Stream<Map<String, dynamic>> get onNotificationNew => _notificationNewController.stream;

  /// Driver's own trip was rerouted around a disruption
  /// (incidents.service.js#createDisruptionAndRerouteTrucks, emitted as
  /// "TRIP_REROUTED" with {trip_id, eta, disruption_id, reason}).
  Stream<Map<String, dynamic>> get onTripRerouted => _tripReroutedController.stream;

  /// A disruption's background reroute batch finished — fan-out to
  /// everyone in the zone/statewide room, not trip-specific
  /// (ws.emitter.js#emitRerouteBatchComplete, event "disruption:rerouted").
  Stream<Map<String, dynamic>> get onDisruptionRerouted => _disruptionReroutedController.stream;

  /// True/false pushed on every connect/disconnect — drives a small
  /// "live"/"reconnecting" indicator if a screen wants to show one.
  Stream<bool> get onConnectionChange => _connectionController.stream;

  bool get isConnected => _socket?.connected ?? false;

  void connect(String accessToken) {
    _lastToken = accessToken;
    _teardown();
    _socket = sio.io(
      Env.wsUrl,
      sio.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': accessToken})
          .enableReconnection()
          .setReconnectionDelay(1000)
          .setReconnectionDelayMax(8000)
          .build(),
    );

    _socket!
      ..onConnect((_) => _connectionController.add(true))
      ..onDisconnect((_) => _connectionController.add(false))
      ..on('trip:assigned', (data) => _emit(_tripAssignedController, data))
      ..on('alert:new', (data) => _emit(_alertNewController, data))
      ..on('notification:new', (data) => _emit(_notificationNewController, data))
      ..on('TRIP_REROUTED', (data) => _emit(_tripReroutedController, data))
      ..on('disruption:rerouted', (data) => _emit(_disruptionReroutedController, data));
  }

  void _emit(StreamController<Map<String, dynamic>> controller, dynamic data) {
    if (data is Map) controller.add(Map<String, dynamic>.from(data));
  }

  /// See the class doc above — call this after any token refresh (or on
  /// app resume, as cheap insurance) rather than trusting a live socket's
  /// in-flight auth data to still be correct.
  void reconnectWithFreshToken(String accessToken) {
    if (accessToken == _lastToken && isConnected) return; // nothing stale to fix
    connect(accessToken);
  }

  void joinTrip(Object tripId) => _socket?.emit('trip:join', tripId);
  void leaveTrip(Object tripId) => _socket?.emit('trip:leave', tripId);

  void _teardown() {
    _socket?.dispose();
    _socket = null;
  }

  void disconnect() {
    _teardown();
    _lastToken = null;
  }

  void dispose() {
    disconnect();
    _tripAssignedController.close();
    _alertNewController.close();
    _notificationNewController.close();
    _tripReroutedController.close();
    _disruptionReroutedController.close();
    _connectionController.close();
  }
}