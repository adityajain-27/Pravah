import '../../../core/network/api_client.dart';
import '../../../shared/models/vehicle.dart';

/// GET /vehicles/me — vehicle.routes.js's driver-only "my rig" endpoint
/// (vehicle.service.js#getMyVehicle looks up by current_driver_id = caller).
class VehicleRepository {
  final _api = ApiClient.instance;

  Future<Vehicle?> getMine() async {
    try {
      return await _api.get<Vehicle>('/vehicles/me', parse: (data) => Vehicle.fromJson(data as Map<String, dynamic>));
    } catch (_) {
      // No vehicle currently assigned — a normal state between trips, not
      // an error the driver dashboard should surface as a failure.
      return null;
    }
  }
}
