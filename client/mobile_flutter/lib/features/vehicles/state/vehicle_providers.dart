import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/models/vehicle.dart';
import '../data/vehicle_repository.dart';

final vehicleRepositoryProvider = Provider((ref) => VehicleRepository());

final myVehicleProvider = FutureProvider.autoDispose<Vehicle?>((ref) async {
  final repo = ref.watch(vehicleRepositoryProvider);
  return repo.getMine();
});
