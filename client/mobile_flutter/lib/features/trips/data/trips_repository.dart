import '../../../core/network/api_client.dart';
import '../../../shared/models/trip.dart';

/// GET /trips is mounted twice server-side (routes/index.js: `/deliveries`
/// and `/trips`, same router) — using `/trips` here since it's the honest
/// resource name (the Prisma model and table are both `trips`).
///
/// requireRole(...TRIP_VIEWERS, "driver") admits a driver, and
/// deliveries.service.js scopes a driver's list to their own trips only
/// — there's no `driver_id` query param to pass client-side, the server
/// enforces "own trips only" for that role regardless of what's asked for.
class TripsRepository {
  final _dio = ApiClient.instance.dio;

  Future<({List<Trip> trips, int total, bool hasNext})> listMyTrips({
    int page = 1,
    int limit = 20,
    TripStatus? status,
  }) {
    return apiCall(() async {
      final res = await _dio.get('/trips', queryParameters: {
        'page': page,
        'limit': limit,
        if (status != null) 'status': status.apiValue,
      });
      final data = res.data['data'] as List;
      final meta = res.data['meta'] as Map<String, dynamic>;
      return (
        trips: data.map((e) => Trip.fromJson(e as Map<String, dynamic>)).toList(),
        total: meta['total'] as int,
        hasNext: meta['hasNext'] as bool,
      );
    });
  }

  Future<Trip> getById(int id) {
    return apiCall(() async {
      final res = await _dio.get('/trips/$id');
      return Trip.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }

  /// TRIP_STATUS_UPDATERS = [driver, admin] in deliveries.routes.js;
  /// deliveries.service.js#updateTripStatus further checks the trip is
  /// this driver's own before allowing the move.
  Future<Trip> updateStatus(int id, TripStatus status) {
    return apiCall(() async {
      final res = await _dio.patch('/trips/$id/status', data: {'status': status.apiValue});
      return Trip.fromJson(res.data['data'] as Map<String, dynamic>);
    });
  }
}
