import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../../core/config/env.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/offline_queue.dart';
import '../data/gps_repository.dart';

/// Runs while a driver has a trip in progress: samples position every
/// [Env.gpsPingIntervalSeconds] and pushes it to the server, queueing
/// on-device (offline_queue.dart) whenever that fails so nothing is lost on
/// a signal-dead stretch of highway — flushed in-order on the next
/// successful tick. This only runs in the foreground (a Dart Timer tied to
/// the widget tree, not a native background service) — full background
/// tracking needs native platform channels this scaffold intentionally
/// leaves for a native engineer to wire per-platform (Android foreground
/// service / iOS background location mode + entitlement).
class LocationTrackingService {
  final GpsRepository _repo;
  final OfflineQueue _queue = OfflineQueue('gps_pings');

  Timer? _timer;
  StreamSubscription<Position>? _positionSub;
  Position? _lastPosition;
  int? _vehicleId;
  int? _tripId;
  bool _running = false;

  LocationTrackingService(this._repo);

  bool get isRunning => _running;

  Future<void> start({required int vehicleId, int? tripId}) async {
    if (_running) {
      _vehicleId = vehicleId;
      _tripId = tripId;
      return;
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      return; // Silently no-op — the trip screen surfaces its own permission prompt/state.
    }

    _vehicleId = vehicleId;
    _tripId = tripId;
    _running = true;

    _positionSub = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 15),
    ).listen((position) => _lastPosition = position);

    _timer = Timer.periodic(Duration(seconds: Env.gpsPingIntervalSeconds), (_) => _tick());
  }

  Future<void> _tick() async {
    // Always try the queue first — sending pings out of order would show a
    // driver's route jumping backwards on the dispatcher's live map.
    await _flushQueue();

    final position = _lastPosition;
    final vehicleId = _vehicleId;
    if (position == null || vehicleId == null) return;

    final eventType = position.speed < 0.5 ? 'stopped_too_long' : 'moving';
    final payload = _repo.buildPingJson(
      vehicleId: vehicleId,
      tripId: _tripId,
      ts: DateTime.now(),
      lat: position.latitude,
      lng: position.longitude,
      speedKmh: position.speed * 3.6,
      eventType: eventType,
    );

    try {
      await _repo.sendPing(
        vehicleId: vehicleId,
        tripId: _tripId,
        ts: DateTime.now(),
        lat: position.latitude,
        lng: position.longitude,
        speedKmh: position.speed * 3.6,
        eventType: eventType,
      );
    } on ApiException catch (e) {
      if (e.isNetworkError) await _queue.enqueue(payload);
      // Non-network failure (e.g. ownership mismatch) — drop rather than
      // requeue something the server will reject forever.
    }
  }

  Future<void> _flushQueue() async {
    final pending = await _queue.peekAll();
    if (pending.isEmpty) return;
    // gps.validation.js caps a batch at 500 — chunk defensively even
    // though a normal offline stretch won't get near that.
    for (var i = 0; i < pending.length; i += 500) {
      final chunk = pending.sublist(i, i + 500 > pending.length ? pending.length : i + 500);
      try {
        await _repo.sendBatch(chunk);
        await _queue.removeAll(chunk);
      } on ApiException {
        break; // still offline — leave the rest queued, try again next tick.
      }
    }
  }

  void stop() {
    _timer?.cancel();
    _positionSub?.cancel();
    _timer = null;
    _positionSub = null;
    _running = false;
    _vehicleId = null;
    _tripId = null;
  }
}

final gpsRepositoryProvider = Provider((ref) => GpsRepository());

final locationTrackingServiceProvider = Provider<LocationTrackingService>((ref) {
  final service = LocationTrackingService(ref.watch(gpsRepositoryProvider));
  ref.onDispose(service.stop);
  return service;
});
