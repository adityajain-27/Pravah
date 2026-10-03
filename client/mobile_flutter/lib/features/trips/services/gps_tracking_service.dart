import 'dart:async';

import 'package:drift/drift.dart' show Value;
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../../../core/database/app_database.dart';
import '../data/gps_repository.dart';

/// Runs the trip's position-ping loop for one trip while it's
/// in_transit, POSTing to /gps/pings and falling back to the local Drift
/// queue on any failure (no signal, timeout, server error).
///
/// **This is the real background version, not the old Timer scaffold.**
/// On Android this now drives `Geolocator.getPositionStream` with
/// `AndroidSettings.foregroundNotificationConfig` set — geolocator_android
/// starts an actual Android foreground service (a real, user-visible
/// "PRAVAH is tracking this trip" notification) for as long as the
/// stream has a listener, which is exactly the native piece the previous
/// pass's Timer couldn't provide: Android does not kill a running
/// foreground service just because the app's UI is backgrounded, so
/// pings keep flowing while the driver is in another app or the screen
/// is off. On iOS, `AppleSettings.allowBackgroundLocationUpdates` does
/// the equivalent (paired with `UIBackgroundModes: [location]` in
/// Info.plist — see SETUP.md).
///
/// **Honest limit that's still true, on any platform:** a foreground
/// service is not immune to aggressive OEM battery managers (some
/// Xiaomi/Oppo/Vivo builds will still kill it unless the driver
/// whitelists the app), and neither this nor any app-level code survives
/// the user explicitly force-stopping the app from Android's app-info
/// screen — that's an OS-level kill, not something any Flutter/native
/// service can override. What *is* fixed vs the old Timer: normal
/// backgrounding (locking the phone, switching apps, the OS's routine
/// background throttling) no longer stops the ping loop.
///
/// Native setup this needs once android/ios folders exist (permissions +
/// Info.plist keys) is documented in SETUP.md — nothing else in this
/// class depends on native code beyond what geolocator's plugin already
/// bundles.
class GpsTrackingService {
  GpsTrackingService({required this.vehicleId, required this.tripId}) : _repo = GpsRepository();

  final int vehicleId;
  final int tripId;
  final GpsRepository _repo;

  StreamSubscription<Position>? _sub;
  DateTime? _lastSentAt;
  static const _minInterval = Duration(seconds: 30);

  bool get isRunning => _sub != null;

  Future<void> start() async {
    if (_sub != null) return;

    // Foreground-service location on Android needs at least
    // "while in use" permission granted first — request it before
    // opening the stream rather than letting the stream silently emit
    // nothing on a denial.
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      return; // caller (GpsTrackingController) just won't see isRunning flip true
    }
    if (!await Geolocator.isLocationServiceEnabled()) return;

    _sub = Geolocator.getPositionStream(locationSettings: _platformLocationSettings()).listen(
      _onPosition,
      onError: (_) {}, // a transient stream error shouldn't tear the subscription down permanently
    );

    // Send one ping immediately rather than waiting for the first
    // qualifying stream event, same intent as the old Timer's
    // "_tick() // send one immediately" comment.
    _tick();
  }

  void stop() {
    _sub?.cancel();
    _sub = null;
    _lastSentAt = null;
  }

  void _onPosition(Position position) {
    final now = DateTime.now();
    if (_lastSentAt != null && now.difference(_lastSentAt!) < _minInterval) return;
    _lastSentAt = now;
    unawaited(_send(position));
  }

  Future<void> _tick() async {
    try {
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
      _lastSentAt = DateTime.now();
      await _send(position);
    } catch (_) {
      // no fix yet this cycle — the stream listener above will pick up
      // the next real position once one arrives
    }
  }

  Future<void> _send(Position position) async {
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

/// Android gets a real foreground-service notification (keeps the
/// process alive through normal backgrounding); iOS gets the background
/// location capability. Any other platform (web, desktop — neither
/// targeted by this app, but geolocator runs on them too) falls back to
/// a plain accuracy-only setting with no background guarantee, which is
/// the honest ceiling on those platforms regardless of app code.
LocationSettings _platformLocationSettings() {
  if (defaultTargetPlatform == TargetPlatform.android) {
    return AndroidSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 0,
      intervalDuration: const Duration(seconds: 30),
      foregroundNotificationConfig: const ForegroundNotificationConfig(
        notificationTitle: 'PRAVAH — trip tracking active',
        notificationText: 'Sharing this trip\'s location with dispatch. Tap to open PRAVAH.',
        enableWakeLock: true,
        setOngoing: true,
      ),
    );
  }
  if (defaultTargetPlatform == TargetPlatform.iOS) {
    return AppleSettings(
      accuracy: LocationAccuracy.high,
      activityType: ActivityType.automotiveNavigation,
      distanceFilter: 0,
      pauseLocationUpdatesAutomatically: false,
      showBackgroundLocationIndicator: true,
      allowBackgroundLocationUpdates: true,
    );
  }
  return const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 0);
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