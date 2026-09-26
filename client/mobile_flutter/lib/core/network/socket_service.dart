import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'socket_client.dart';

/// Broadcasts the four realtime events this app cares about
/// (server/src/integrations/websocket/ws.emitter.js) as Dart streams, so
/// any feature can listen without touching socket.io directly. Connected
/// once on login (see features/auth/state/auth_controller.dart) and torn
/// down on logout.
class SocketService {
  final _tripAssignedCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _gpsUpdateCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationCtrl = StreamController<Map<String, dynamic>>.broadcast();
  final _alertCtrl = StreamController<Map<String, dynamic>>.broadcast();

  Stream<Map<String, dynamic>> get onTripAssigned => _tripAssignedCtrl.stream;
  Stream<Map<String, dynamic>> get onGpsUpdate => _gpsUpdateCtrl.stream;
  Stream<Map<String, dynamic>> get onNotification => _notificationCtrl.stream;
  Stream<Map<String, dynamic>> get onAlert => _alertCtrl.stream;

  bool _wired = false;

  void connect(String accessToken) {
    final socket = SocketClient.connect(accessToken);
    if (!_wired) {
      socket.on('trip:assigned', (data) => _safeAdd(_tripAssignedCtrl, data));
      socket.on('gps:update', (data) => _safeAdd(_gpsUpdateCtrl, data));
      socket.on('notification:new', (data) => _safeAdd(_notificationCtrl, data));
      socket.on('alert:new', (data) => _safeAdd(_alertCtrl, data));
      _wired = true;
    } else {
      // Reconnect after a token refresh replaced the socket instance —
      // re-attach the same listeners to the new instance.
      socket.on('trip:assigned', (data) => _safeAdd(_tripAssignedCtrl, data));
      socket.on('gps:update', (data) => _safeAdd(_gpsUpdateCtrl, data));
      socket.on('notification:new', (data) => _safeAdd(_notificationCtrl, data));
      socket.on('alert:new', (data) => _safeAdd(_alertCtrl, data));
    }
  }

  void _safeAdd(StreamController<Map<String, dynamic>> ctrl, dynamic data) {
    if (data is Map) {
      ctrl.add(Map<String, dynamic>.from(data));
    }
  }

  void joinTrip(Object tripId) => SocketClient.joinTrip(tripId);
  void leaveTrip(Object tripId) => SocketClient.leaveTrip(tripId);

  void disconnect() => SocketClient.disconnect();

  void dispose() {
    _tripAssignedCtrl.close();
    _gpsUpdateCtrl.close();
    _notificationCtrl.close();
    _alertCtrl.close();
  }
}

final socketServiceProvider = Provider<SocketService>((ref) {
  final service = SocketService();
  ref.onDispose(service.dispose);
  return service;
});
