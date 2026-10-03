/// Mirrors the Prisma `TripStatus` enum (schema.prisma) exactly — these
/// are the only four values the server ever sends or accepts on
/// PATCH /trips/:id/status.
enum TripStatus {
  assigned,
  inTransit,
  delayed,
  delivered;

  static TripStatus fromApi(String value) {
    switch (value) {
      case 'assigned':
        return TripStatus.assigned;
      case 'in_transit':
        return TripStatus.inTransit;
      case 'delayed':
        return TripStatus.delayed;
      case 'delivered':
        return TripStatus.delivered;
      default:
        throw ArgumentError('Unknown trip status from API: $value');
    }
  }

  String get apiValue {
    switch (this) {
      case TripStatus.assigned:
        return 'assigned';
      case TripStatus.inTransit:
        return 'in_transit';
      case TripStatus.delayed:
        return 'delayed';
      case TripStatus.delivered:
        return 'delivered';
    }
  }

  String get label {
    switch (this) {
      case TripStatus.assigned:
        return 'Assigned';
      case TripStatus.inTransit:
        return 'In transit';
      case TripStatus.delayed:
        return 'Delayed';
      case TripStatus.delivered:
        return 'Delivered';
    }
  }
}

/// Mirrors the Prisma `CommodityType` enum. Kept as a raw pass-through
/// string→label map rather than a closed enum: the server is the source
/// of truth and a new commodity type should render (with its raw value)
/// rather than crash an old client build.
String commodityLabel(String raw) {
  return raw
      .split('_')
      .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
      .join(' ');
}

class TripShipment {
  final int id;
  final String commodityType;
  final String? priority;
  final double? quantity;
  final String status;

  const TripShipment({
    required this.id,
    required this.commodityType,
    required this.status,
    this.priority,
    this.quantity,
  });

  factory TripShipment.fromJson(Map<String, dynamic> json) {
    return TripShipment(
      id: json['shipment_id'] as int,
      commodityType: json['commodity_type'] as String,
      priority: json['priority'] as String?,
      quantity: (json['quantity'] as num?)?.toDouble(),
      status: json['status'] as String,
    );
  }
}

class TripVehicle {
  final int id;
  final String regNo;
  final String type;

  const TripVehicle({required this.id, required this.regNo, required this.type});

  factory TripVehicle.fromJson(Map<String, dynamic> json) {
    return TripVehicle(
      id: json['vehicle_id'] as int,
      regNo: json['reg_no'] as String,
      type: json['type'] as String,
    );
  }
}

class TripEndpoint {
  final double lat;
  final double lng;
  const TripEndpoint({required this.lat, required this.lng});

  factory TripEndpoint.fromJson(Map<String, dynamic> json) =>
      TripEndpoint(lat: (json['lat'] as num).toDouble(), lng: (json['lng'] as num).toDouble());
}

/// A single [lat, lng] point on the server-computed route line.
/// Deliberately a plain value (not latlong2's LatLng) so this model has no
/// dependency on the maps package — live_map_screen.dart converts it.
class RoutePoint {
  final double lat;
  final double lng;
  const RoutePoint(this.lat, this.lng);
}

/// Parses `planned_route_geom` — a GeoJSON LineString
/// (`{type:"LineString", coordinates:[[lng,lat],...]}`) written by
/// deliveries.repository.js and read back via ST_AsGeoJSON. Coordinates
/// are [lng, lat] per the GeoJSON spec, so they're flipped here once,
/// centrally, instead of by every screen that wants the route.
List<RoutePoint> _parsePlannedRoute(dynamic geom) {
  if (geom is! Map<String, dynamic>) return const [];
  final coords = geom['coordinates'];
  if (coords is! List) return const [];
  return coords
      .whereType<List>()
      .where((pair) => pair.length >= 2)
      .map((pair) => RoutePoint((pair[1] as num).toDouble(), (pair[0] as num).toDouble()))
      .toList();
}

/// Matches TRIP_INCLUDE in deliveries.repository.js exactly: shipment,
/// vehicle (with current_driver), driver — plus the enrichment
/// deliveries.service.js#present adds on top (origin/destination place
/// names + coordinates from repo.findTripEndpoints, and distance_km from
/// repo.findPlannedRoutes) on every list/get/create/status-update
/// response. Each present/null the same way the server sends it.
class Trip {
  final int id;
  final TripStatus status;
  final TripShipment? shipment;
  final TripVehicle? vehicle;
  final String? originName;
  final String? destinationName;
  final TripEndpoint? origin;
  final TripEndpoint? destination;
  final double? distanceKm;
  final DateTime? scheduledDepartureAt;
  final DateTime? eta;
  final DateTime? etaP90;
  final DateTime? actualArrivedAt;
  final List<RoutePoint> plannedRoute;

  const Trip({
    required this.id,
    required this.status,
    this.shipment,
    this.vehicle,
    this.originName,
    this.destinationName,
    this.origin,
    this.destination,
    this.distanceKm,
    this.scheduledDepartureAt,
    this.eta,
    this.etaP90,
    this.actualArrivedAt,
    this.plannedRoute = const [],
  });

  factory Trip.fromJson(Map<String, dynamic> json) {
    return Trip(
      id: json['trip_id'] as int,
      status: TripStatus.fromApi(json['status'] as String),
      shipment: json['shipment'] != null
          ? TripShipment.fromJson(json['shipment'] as Map<String, dynamic>)
          : null,
      vehicle: json['vehicle'] != null
          ? TripVehicle.fromJson(json['vehicle'] as Map<String, dynamic>)
          : null,
      originName: json['origin_name'] as String?,
      destinationName: json['destination_name'] as String?,
      origin: json['origin'] != null ? TripEndpoint.fromJson(json['origin'] as Map<String, dynamic>) : null,
      destination:
          json['destination'] != null ? TripEndpoint.fromJson(json['destination'] as Map<String, dynamic>) : null,
      distanceKm: (json['distance_km'] as num?)?.toDouble(),
      scheduledDepartureAt: json['scheduled_departure_at'] != null
          ? DateTime.tryParse(json['scheduled_departure_at'] as String)
          : null,
      eta: json['eta'] != null ? DateTime.tryParse(json['eta'] as String) : null,
      etaP90: json['eta_p90'] != null ? DateTime.tryParse(json['eta_p90'] as String) : null,
      actualArrivedAt: json['actual_arrived_at'] != null
          ? DateTime.tryParse(json['actual_arrived_at'] as String)
          : null,
      plannedRoute: _parsePlannedRoute(json['planned_route_geom']),
    );
  }

  /// Prefers the real route ("Guwahati → Dibrugarh") once
  /// findTripEndpoints has resolved place names; falls back to
  /// commodity+vehicle only for a trip whose shipment has no geocoded
  /// endpoints yet (endpointRow null server-side).
  String get label {
    if (originName != null && destinationName != null) return '$originName → $destinationName';
    if (destinationName != null) return 'To $destinationName';
    final commodity = shipment != null ? commodityLabel(shipment!.commodityType) : 'Shipment';
    final vehicleTag = vehicle != null ? ' · ${vehicle!.regNo}' : '';
    return '$commodity #${shipment?.id ?? id}$vehicleTag';
  }

  /// Next status a driver can move this trip to via the swipe action, or
  /// null once it's terminal — mirrors the only transitions the driver
  /// flow is meant to drive (assigned → in_transit → delivered).
  TripStatus? get nextStatus {
    switch (status) {
      case TripStatus.assigned:
        return TripStatus.inTransit;
      case TripStatus.inTransit:
      case TripStatus.delayed:
        return TripStatus.delivered;
      case TripStatus.delivered:
        return null;
    }
  }
}