import '../../../core/network/api_client.dart';
import '../../../shared/models/trip.dart';

/// GET/PATCH /trips — deliveries.routes.js allows the `driver` role on all
/// three, and deliveries.service.js scopes list/getById to the caller's own
/// trips when they're a driver (not a query param the client sets; the
/// server enforces it), so no `driver_id` filter is sent from here.
class TripRepository {
  final _api = ApiClient.instance;

  Future<List<Trip>> listMyTrips({TripStatus? status, int page = 1, int limit = 50}) async {
    final envelope = await _api.getPaginated<List<Trip>>(
      '/trips',
      query: {
        'page': page,
        'limit': limit,
        if (status != null) 'status': status.apiValue,
      },
      parse: (data) => (data as List).map((e) => Trip.fromJson(e as Map<String, dynamic>)).toList(),
    );
    return envelope.data;
  }

  Future<Trip> getById(int id) {
    return _api.get<Trip>('/trips/$id', parse: (data) => Trip.fromJson(data as Map<String, dynamic>));
  }

  Future<Trip> updateStatus(int id, TripStatus status) {
    return _api.patch<Trip>(
      '/trips/$id/status',
      data: {'status': status.apiValue},
      parse: (data) => Trip.fromJson(data as Map<String, dynamic>),
    );
  }
}
