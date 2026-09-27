import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import '../../../shared/models/trip.dart';
import '../../trips/state/trip_providers.dart';
import '../data/router_repository.dart';

final routerRepositoryProvider = Provider((ref) => RouterRepository());

/// Route line for the driver's current active trip.
///
/// Priority order, cheapest/most-trustworthy first:
///  1. `trip.plannedRoute` — the route the server already computed and
///     stored on the trip (planned_route_geom, written by
///     deliveries.service.js#createTrip). No network call needed.
///  2. A live OSRM call via [RouterRepository], if the trip has
///     origin/destination coordinates but no stored geometry yet.
///  3. A straight origin→destination line, if the router call also fails —
///     better than an empty map, and honest: it's visibly a straight line,
///     not a fabricated road route.
///  4. Empty, if there's no trip or no coordinates at all.
final activeTripRouteProvider = FutureProvider.autoDispose<List<LatLng>>((ref) async {
  final trip = ref.watch(activeTripProvider);
  if (trip == null) return const [];

  if (trip.plannedRoute.isNotEmpty) {
    return trip.plannedRoute.map((p) => LatLng(p.lat, p.lng)).toList();
  }

  final origin = trip.origin;
  final destination = trip.destination;
  if (origin == null || destination == null) return const [];

  final repo = ref.watch(routerRepositoryProvider);
  final routed = await repo.getRoute(origin, destination);
  if (routed.isNotEmpty) return routed;

  return [LatLng(origin.lat, origin.lng), LatLng(destination.lat, destination.lng)];
});