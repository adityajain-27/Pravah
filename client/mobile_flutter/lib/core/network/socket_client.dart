import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config/env.dart';

/// Thin wrapper over the raw Socket.IO client. Auth is a JWT in the
/// handshake, not a cookie — ws.server.js reads socket.handshake.auth.token
/// only (server/src/integrations/websocket/ws.server.js).
///
/// Server-side rooms (auto-joined on connect, based on the JWT):
///   user:<user_id>   — direct pings: "trip:assigned", "notification:new"
///   zone:<zone_id>   — district-scoped broadcast: "alert:new"
/// trip:<trip_id> is opt-in via "trip:join", for "gps:update" — used here
/// while a driver/officer is viewing a specific trip's live tracking.
class SocketClient {
  SocketClient._();
  static io.Socket? _socket;

  static io.Socket connect(String accessToken) {
    _socket?.dispose();
    _socket = io.io(
      Env.wsUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': accessToken})
          .enableReconnection()
          .setReconnectionDelay(1000)
          .setReconnectionDelayMax(8000)
          .build(),
    );
    return _socket!;
  }

  static io.Socket? get socket => _socket;

  static void joinTrip(Object tripId) => _socket?.emit('trip:join', tripId);
  static void leaveTrip(Object tripId) => _socket?.emit('trip:leave', tripId);

  static void disconnect() {
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
  }
}
