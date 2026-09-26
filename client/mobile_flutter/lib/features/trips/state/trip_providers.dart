import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/socket_service.dart';
import '../../../shared/models/trip.dart';
import '../../vehicle/data/vehicle_repository.dart';
import '../data/trip_repository.dart';

final tripRepositoryProvider = Provider((ref) => TripRepository());
final vehicleRepositoryProvider = Provider((ref) => VehicleRepository());

/// All of the signed-in driver's trips, newest dispatch first (server
/// already orders `created_at desc` — deliveries.service.js#listTrips).
/// Auto-refreshes when the socket reports a fresh "trip:assigned" for this
/// driver, so a new dispatch shows up without a manual pull-to-refresh.
final myTripsProvider = FutureProvider.autoDispose<List<Trip>>((ref) async {
  final socket = ref.watch(socketServiceProvider);
  final sub = socket.onTripAssigned.listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);
  return ref.watch(tripRepositoryProvider).listMyTrips();
});

/// The one trip a driver is actively working, if any — first non-terminal
/// trip in the list. `null` means nothing currently assigned.
final activeTripProvider = Provider.autoDispose<Trip?>((ref) {
  final trips = ref.watch(myTripsProvider).valueOrNull ?? const [];
  for (final trip in trips) {
    if (!trip.status.isTerminal) return trip;
  }
  return null;
});

final myVehicleProvider = FutureProvider.autoDispose((ref) => ref.watch(vehicleRepositoryProvider).getMine());

/// One trip's live detail — joins the trip's socket room for "gps:update"
/// while the screen is open (ws.server.js only relays gps:update to
/// sockets that opted into "trip:<id>" via trip:join) and leaves it on
/// dispose, so the phone isn't subscribed to rooms for trips it's not
/// looking at.
class TripDetailController extends StateNotifier<AsyncValue<Trip>> {
  final int tripId;
  final TripRepository _repo;
  final SocketService _socket;
  StreamSubscription? _gpsSub;

  TripDetailController(this.tripId, this._repo, this._socket) : super(const AsyncValue.loading()) {
    _load();
    _socket.joinTrip(tripId);
    _gpsSub = _socket.onGpsUpdate.listen(_onGpsUpdate);
  }

  Future<void> _load() async {
    state = const AsyncValue.loading();
    state = await AsyncValue.guard(() => _repo.getById(tripId));
  }

  void _onGpsUpdate(Map<String, dynamic> payload) {
    final incomingTripId = payload['trip_id'];
    if (incomingTripId != null && incomingTripId.toString() != tripId.toString()) return;
    // A full re-fetch is simplest and correct here — gps:update fires at
    // most every ~20s per driver (Env.gpsPingIntervalSeconds), so refetching
    // the trip (which includes latest_gps_ping) on each event is cheap and
    // keeps this in lockstep with whatever the server computed (ETA, etc.)
    // rather than this client re-deriving it from a raw ping.
    _load();
  }

  Future<void> updateStatus(TripStatus newStatus) async {
    final previous = state;
    if (previous is AsyncData<Trip>) {
      state = AsyncValue.data(previous.value.copyWithStatus(newStatus));
    }
    try {
      final updated = await _repo.updateStatus(tripId, newStatus);
      state = AsyncValue.data(updated);
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      await _load();
      rethrow;
    }
  }

  @override
  void dispose() {
    _socket.leaveTrip(tripId);
    _gpsSub?.cancel();
    super.dispose();
  }
}

final tripDetailProvider = StateNotifierProvider.autoDispose
    .family<TripDetailController, AsyncValue<Trip>, int>((ref, tripId) {
  return TripDetailController(tripId, ref.watch(tripRepositoryProvider), ref.watch(socketServiceProvider));
});
