import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/models/vehicle.dart';

/// requireRole("driver") only — vehicle.routes.js registers "/me" before
/// "/:id" specifically so it isn't shadowed by the id route.
class VehicleRepository {
  final _dio = ApiClient.instance.dio;

  /// Returns null if this driver has no vehicle currently assigned
  /// (vehicle.service.js#getMine 404s in that case — not an error state
  /// worth surfacing as one, a driver between assignments is normal).
  Future<Vehicle?> getMine() async {
    try {
      return await apiCall(() async {
        final res = await _dio.get('/vehicles/me');
        return Vehicle.fromJson(res.data['data'] as Map<String, dynamic>);
      });
    } on ApiException catch (e) {
      if (e.statusCode == 404) return null;
      rethrow;
    }
  }
}
