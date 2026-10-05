import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/models/trip.dart';
import '../data/trips_repository.dart';

final tripsRepositoryProvider = Provider((ref) => TripsRepository());

/// The logged-in driver's own trips — the server enforces "own trips
/// only" for the driver role (deliveries.service.js), so this is simply
/// "all trips", no client-side filtering needed or possible.
/// autoDispose + ref.invalidate(myTripsProvider) is the pull-to-refresh
/// pattern used across every list screen in this app.
final myTripsProvider = FutureProvider.autoDispose<List<Trip>>((ref) async {
  final repo = ref.watch(tripsRepositoryProvider);
  final result = await repo.listMyTrips(limit: 50);
  return result.trips;
});

/// Convenience derived view: the one trip a driver is actively working —
/// prefers in_transit/delayed (already underway) over merely assigned.
final activeTripProvider = Provider.autoDispose<Trip?>((ref) {
  final trips = ref.watch(myTripsProvider).valueOrNull;
  if (trips == null || trips.isEmpty) return null;
  for (final t in trips) {
    if (t.status == TripStatus.inTransit || t.status == TripStatus.delayed) return t;
  }
  for (final t in trips) {
    if (t.status == TripStatus.assigned) return t;
  }
  return null;
});

/// The rest of today's assigned/in-progress work, excluding whichever
/// trip is currently "active" above.
final upcomingTripsProvider = Provider.autoDispose<List<Trip>>((ref) {
  final trips = ref.watch(myTripsProvider).valueOrNull ?? const [];
  final active = ref.watch(activeTripProvider);
  return trips
      .where((t) => t.id != active?.id && t.status != TripStatus.delivered)
      .toList();
});

class TripStatusController extends StateNotifier<AsyncValue<void>> {
  TripStatusController(this._repo, this._ref) : super(const AsyncData(null));
  final TripsRepository _repo;
  final Ref _ref;

  Future<Trip?> advance(Trip trip) async {
    final next = trip.nextStatus;
    if (next == null) return null;
    state = const AsyncLoading();
    try {
      final updated = await _repo.updateStatus(trip.id, next);
      state = const AsyncData(null);
      // BUG FIX: the PATCH succeeded but nothing ever told myTripsProvider
      // to refetch, so the swipe card kept showing "Swipe to start trip"
      // (the old, pre-update status) until the driver manually pulled to
      // refresh or left and reopened the tab. Invalidating here is what
      // makes the swipe visibly do something immediately.
      _ref.invalidate(myTripsProvider);
      return updated;
    } catch (err, st) {
      state = AsyncError(err, st);
      return null;
    }
  }

  Future<Trip?> markDelayed(Trip trip) async {
    state = const AsyncLoading();
    try {
      final updated = await _repo.updateStatus(trip.id, TripStatus.delayed);
      state = const AsyncData(null);
      _ref.invalidate(myTripsProvider);
      return updated;
    } catch (err, st) {
      state = AsyncError(err, st);
      return null;
    }
  }
}

final tripStatusControllerProvider =
    StateNotifierProvider.autoDispose<TripStatusController, AsyncValue<void>>((ref) {
  return TripStatusController(ref.watch(tripsRepositoryProvider), ref);
});