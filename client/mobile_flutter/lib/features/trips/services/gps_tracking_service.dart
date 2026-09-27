import 'dart:async';

import 'package:drift/drift.dart' show Value;
import 'package:geolocator/geolocator.dart';
import '../../../core/database/app_database.dart';
import '../data/gps_repository.dart';

/// Runs a 30-second position-ping loop for one trip while it's
/// in_transit, POSTing to /gps/pings and falling back to the local Drift
/// queue on any failure (no signal, timeout, server error).
///
/// Scope, stated plainly: this is an in-app `Timer`, not a platform
/// background service (no `flutter_background_service`/WorkManager here)
/// — it keeps sending while the app is foregrounded or lightly
/// backgrounded by the OS, but a fully-killed app stops pinging until
/// reopened. Wiring true background execution is a real, separate piece
/// of native platform work (foreground-service notification on Android,
/// background location mode on iOS) beyond what this pass covers.
class GpsTrackingService {
  GpsTrackingService({required this.vehicleId, required this.tripId}) : _repo = GpsRepository();

  final int vehicleId;
  final int tripId;
  final GpsRepository _repo;

  Timer? _timer;
  static const _interval = Duration(seconds: 30);

  bool get isRunning => _timer != null;

  void start() {
    if (_timer != null) return;
    _tick(); // send one immediately rather than waiting a full interval
    _timer = Timer.periodic(_interval, (_) => _tick());
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
  }

  Future<void> _tick() async {
    late Position position;
    try {
      position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
    } catch (_) {
      return; // no fix this cycle (permission revoked, GPS off) — retry next tick
    }

    final draft = GpsPingDraft(
      vehicleId: vehicleId,
      tripId: tripId,
      ts: DateTime.now(),
      lat: position.latitude,
      lng: position.longitude,
      speedKmh: position.speed.isFinite && position.speed >= 0 ? position.speed * 3.6 : null,
      eventType: (position.speed.isFinite && position.speed < 0.5) ? 'stopped_too_long' : 'moving',
    );

    try {
      await _repo.sendPing(draft);
      // A live ping just succeeded — worth trying the backlog too,
      // rather than waiting for a separate connectivity-change event.
      unawaited(flushQueuedGpsPings());
    } catch (_) {
      await AppDatabase.instance.enqueuePing(
        PendingGpsPingsCompanion(
          vehicleId: Value(draft.vehicleId),
          tripId: Value(draft.tripId),
          ts: Value(draft.ts),
          lat: Value(draft.lat),
          lng: Value(draft.lng),
          speedKmh: Value(draft.speedKmh),
          eventType: Value(draft.eventType),
        ),
      );
    }
  }
}

bool _flushingGpsQueue = false;

/// Standalone flush — deliberately not tied to a live GpsTrackingService
/// instance, since a queued ping already carries its own vehicle/trip id
/// and needs to go out even after that trip ended or the driver reopened
/// the app. Called both from a live tick (above) and from the
/// connectivity-restored listener in gps_tracking_controller.dart.
Future<void> flushQueuedGpsPings() async {
  if (_flushingGpsQueue) return;
  _flushingGpsQueue = true;
  try {
    final queued = await AppDatabase.instance.allQueuedPings();
    if (queued.isEmpty) return;
    final drafts = queued
        .map((q) => GpsPingDraft(
              vehicleId: q.vehicleId,
              tripId: q.tripId,
              ts: q.ts,
              lat: q.lat,
              lng: q.lng,
              speedKmh: q.speedKmh,
              eventType: q.eventType,
            ))
        .toList();
    await GpsRepository().sendBatch(drafts);
    await AppDatabase.instance.deletePings(queued.map((q) => q.id));
  } catch (_) {
    // Still offline, or the server rejected the batch — leave everything
    // queued and try again on the next trigger.
  } finally {
    _flushingGpsQueue = false;
  }
}
