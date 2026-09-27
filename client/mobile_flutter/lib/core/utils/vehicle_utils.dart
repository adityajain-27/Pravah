enum VehicleType { bus, miniBus, van, auto, eRickshaw }

enum VehicleStatus { active, inactive, maintenance }

VehicleType vehicleTypeFromString(String value) {
  switch (value.toLowerCase()) {
    case 'bus':
      return VehicleType.bus;
    case 'minibus':
    case 'mini_bus':
    case 'mini bus':
      return VehicleType.miniBus;
    case 'van':
      return VehicleType.van;
    case 'auto':
      return VehicleType.auto;
    case 'erickshaw':
    case 'e_rickshaw':
    case 'e-rickshaw':
      return VehicleType.eRickshaw;
    default:
      return VehicleType.bus;
  }
}

VehicleStatus vehicleStatusFromString(String value) {
  switch (value.toLowerCase()) {
    case 'active':
      return VehicleStatus.active;
    case 'inactive':
      return VehicleStatus.inactive;
    case 'maintenance':
      return VehicleStatus.maintenance;
    default:
      return VehicleStatus.inactive;
  }
}

String vehicleTypeLabel(VehicleType type) {
  switch (type) {
    case VehicleType.bus:
      return "Bus";
    case VehicleType.miniBus:
      return "Mini Bus";
    case VehicleType.van:
      return "Van";
    case VehicleType.auto:
      return "Auto";
    case VehicleType.eRickshaw:
      return "E-Rickshaw";
  }
}

String vehicleStatusLabel(VehicleStatus status) {
  switch (status) {
    case VehicleStatus.active:
      return "Active";
    case VehicleStatus.inactive:
      return "Inactive";
    case VehicleStatus.maintenance:
      return "Maintenance";
  }
}