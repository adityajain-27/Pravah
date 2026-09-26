/// Matches schema.prisma's VehicleStatus enum.
enum VehicleStatus {
  available,
  onTrip,
  maintenance,
  offline;

  static VehicleStatus fromApi(String value) {
    switch (value) {
      case 'on_trip':
        return VehicleStatus.onTrip;
      case 'maintenance':
        return VehicleStatus.maintenance;
      case 'offline':
        return VehicleStatus.offline;
      default:
        return VehicleStatus.available;
    }
  }

  String get label {
    switch (this) {
      case VehicleStatus.available:
        return 'Available';
      case VehicleStatus.onTrip:
        return 'On trip';
      case VehicleStatus.maintenance:
        return 'In maintenance';
      case VehicleStatus.offline:
        return 'Offline';
    }
  }
}

/// Matches schema.prisma's VehicleType enum.
enum VehicleKind {
  truck,
  miniTruck,
  pickup,
  motorcycle,
  boat,
  other;

  static VehicleKind fromApi(String value) {
    switch (value) {
      case 'mini_truck':
        return VehicleKind.miniTruck;
      case 'pickup':
        return VehicleKind.pickup;
      case 'motorcycle':
        return VehicleKind.motorcycle;
      case 'boat':
        return VehicleKind.boat;
      case 'other':
        return VehicleKind.other;
      default:
        return VehicleKind.truck;
    }
  }

  String get label {
    switch (this) {
      case VehicleKind.truck:
        return 'Truck';
      case VehicleKind.miniTruck:
        return 'Mini truck';
      case VehicleKind.pickup:
        return 'Pickup';
      case VehicleKind.motorcycle:
        return 'Motorcycle';
      case VehicleKind.boat:
        return 'Boat';
      case VehicleKind.other:
        return 'Vehicle';
    }
  }
}

double? _asDouble(dynamic v) {
  if (v == null) return null;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString());
}

/// A Prisma `Vehicle` row, straight off GET /vehicles/me — the server sends
/// this back unshaped (no custom present() in vehicle.service.js), so
/// gvw_tonnes/height_m/width_m arrive as Decimal.js JSON (strings) rather
/// than numbers; parsed defensively either way.
class Vehicle {
  final int id;
  final String regNo;
  final VehicleKind type;
  final double? gvwTonnes;
  final double? heightM;
  final double? widthM;
  final String? currentDriverId;
  final String? deviceId;
  final VehicleStatus status;

  const Vehicle({
    required this.id,
    required this.regNo,
    required this.type,
    this.gvwTonnes,
    this.heightM,
    this.widthM,
    this.currentDriverId,
    this.deviceId,
    required this.status,
  });

  factory Vehicle.fromJson(Map<String, dynamic> json) {
    return Vehicle(
      id: (json['vehicle_id'] as num).toInt(),
      regNo: (json['reg_no'] as String?) ?? '—',
      type: VehicleKind.fromApi(json['type'] as String? ?? 'truck'),
      gvwTonnes: _asDouble(json['gvw_tonnes']),
      heightM: _asDouble(json['height_m']),
      widthM: _asDouble(json['width_m']),
      currentDriverId: json['current_driver_id'] as String?,
      deviceId: json['device_id'] as String?,
      status: VehicleStatus.fromApi(json['status'] as String? ?? 'available'),
    );
  }
}
