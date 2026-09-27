import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/database/app_database.dart';
import '../../../core/services/connectivity_service.dart';
import '../../../shared/models/trip.dart';
import '../services/gps_tracking_service.dart';

/// Owns at most one live [GpsTrackingService]. `sync()` is called from
/// DriverHomeScreen via `ref.listen(activeTripProvider, ...)` every time
/// the active trip changes — starts tracking when a trip becomes
/// in_transit/delayed, stops it otherwise (delivered, reassigned, none).
///
/// Deliberately not autoDispose: the controller (and any timer it's
/// running) must survive the driver switching to the Map/Profile tab.
/// StatefulShellRoute.indexedStack keeps every branch's widget tree
/// mounted in the background, so the Home branch's providers — this one
/// included — stay alive across tab switches regardless.
class GpsTrackingController {
  GpsTrackingService? _service;
  int? _trackedTripId;

  bool get isTracking => _service?.isRunning ?? false;

  void sync(Trip? activeTrip) {
    final shouldTrack = activeTrip != null &&
        activeTrip.vehicle != null &&
        (activeTrip.status == TripStatus.inTransit || activeTrip.status == TripStatus.delayed);

    if (!shouldTrack) {
      _stop();
      return;
    }

    if (_trackedTripId == activeTrip.id && _service != null) return; // already tracking this trip

    _stop();
    _trackedTripId = activeTrip.id;
    _service = GpsTrackingService(vehicleId: activeTrip.vehicle!.id, tripId: activeTrip.id)..start();
  }

  void _stop() {
    _service?.stop();
    _service = null;
    _trackedTripId = null;
  }
}

final gpsTrackingControllerProvider = Provider<GpsTrackingController>((ref) {
  final controller = GpsTrackingController();
  ref.onDispose(controller._stop);
  return controller;
});

/// Instantiated once from PravaahApp so it's alive for the whole app
/// session regardless of which screen is showing: whenever the device
/// comes back online, try flushing whatever GPS pings piled up while it
/// was offline.
final gpsQueueFlusherProvider = Provider<void>((ref) {
  final sub = ConnectivityService.onStatusChange.listen((online) {
    if (online) flushQueuedGpsPings();
  });
  ref.onDispose(sub.cancel);
});

/// Live count of pings still waiting to leave the device — surfaced as a
/// small indicator on the driver home screen so a driver in a dead zone
/// can see tracking is still happening locally, not silently failing.
final queuedGpsPingCountProvider = StreamProvider<int>((ref) {
  return AppDatabase.instance.watchQueuedPingCount();
});
