/// Prisma `VehicleStatus` enum — schema.prisma marks this one
/// "(inferred — not fully enumerated on the diagram, just \"status\")",
/// so this is kept as a raw string with a label fallback rather than a
/// closed enum that could throw on a value nobody documented yet.
String vehicleStatusLabel(String raw) => switch (raw) {
      'available' => 'Available',
      'on_trip' => 'On trip',
      'maintenance' => 'Maintenance',
      'offline' => 'Offline',
      _ => raw,
    };

String vehicleTypeLabel(String raw) => raw
    .split('_')
    .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
    .join(' ');

/// Matches the Vehicle model in schema.prisma exactly (the fields GET
/// /vehicles/me actually returns for the calling driver).
class Vehicle {
  final int id;
  final String regNo;
  final String type;
  final String status;
  final double? gvwTonnes;
  final double? heightM;
  final double? widthM;

  const Vehicle({
    required this.id,
    required this.regNo,
    required this.type,
    required this.status,
    this.gvwTonnes,
    this.heightM,
    this.widthM,
  });

  factory Vehicle.fromJson(Map<String, dynamic> json) {
    return Vehicle(
      id: json['vehicle_id'] as int,
      regNo: json['reg_no'] as String,
      type: json['type'] as String,
      status: json['status'] as String,
      gvwTonnes: (json['gvw_tonnes'] as num?)?.toDouble(),
      heightM: (json['height_m'] as num?)?.toDouble(),
      widthM: (json['width_m'] as num?)?.toDouble(),
    );
  }
}
