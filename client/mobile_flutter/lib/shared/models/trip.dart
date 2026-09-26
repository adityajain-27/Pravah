import 'package:latlong2/latlong.dart';
import '../utils/geojson.dart';

/// Matches deliveries.validation.js#TRIP_STATUSES exactly — the only four
/// values PATCH /trips/:id/status accepts.
enum TripStatus {
  assigned,
  inTransit,
  delayed,
  delivered;

  static TripStatus fromApi(String value) {
    switch (value) {
      case 'in_transit':
        return TripStatus.inTransit;
      case 'delayed':
        return TripStatus.delayed;
      case 'delivered':
        return TripStatus.delivered;
      default:
        return TripStatus.assigned;
    }
  }

  String get apiValue {
    switch (this) {
      case TripStatus.inTransit:
        return 'in_transit';
      case TripStatus.delayed:
        return 'delayed';
      case TripStatus.delivered:
        return 'delivered';
      case TripStatus.assigned:
        return 'assigned';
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

  bool get isTerminal => this == TripStatus.delivered;

  /// What a driver can legally move a trip to next — deliveries.service.js
  /// only refuses a change once a trip is already "delivered"; every other
  /// transition is server-accepted, but these are the sane operator moves
  /// this UI offers (skipping, say, delayed -> assigned, which would be a
  /// confusing thing to let a driver tap).
  List<TripStatus> get nextActions {
    switch (this) {
      case TripStatus.assigned:
        return [TripStatus.inTransit];
      case TripStatus.inTransit:
        return [TripStatus.delayed, TripStatus.delivered];
      case TripStatus.delayed:
        return [TripStatus.inTransit, TripStatus.delivered];
      case TripStatus.delivered:
        return const [];
    }
  }
}

class GeoPointModel {
  final double lat;
  final double lng;
  const GeoPointModel(this.lat, this.lng);

  factory GeoPointModel.fromJson(Map<String, dynamic> json) =>
      GeoPointModel((json['lat'] as num).toDouble(), (json['lng'] as num).toDouble());

  LatLng get latLng => LatLng(lat, lng);
}

class TripGpsPing {
  final String id;
  final int? tripId;
  final int? vehicleId;
  final DateTime ts;
  final LatLng? position;
  final double? speedKmh;
  final String eventType;

  const TripGpsPing({
    required this.id,
    this.tripId,
    this.vehicleId,
    required this.ts,
    this.position,
    this.speedKmh,
    required this.eventType,
  });

  factory TripGpsPing.fromJson(Map<String, dynamic> json) {
    return TripGpsPing(
      id: json['id'].toString(),
      tripId: (json['trip_id'] as num?)?.toInt(),
      vehicleId: (json['vehicle_id'] as num?)?.toInt(),
      ts: DateTime.tryParse(json['ts']?.toString() ?? '') ?? DateTime.now(),
      position: GeoJson.point(json['geom']),
      speedKmh: (json['speed_kmh'] as num?)?.toDouble(),
      eventType: (json['event_type'] as String?) ?? 'moving',
    );
  }
}

/// Matches deliveries.service.js#present's shaped response for a Trip row —
/// the server has already flattened BigInt ids to strings, parsed geometry
/// GeoJSON, and joined in the shipment's origin/destination place names.
class Trip {
  final int id;
  final int? shipmentId;
  final int? vehicleId;
  final String? driverId;
  final TripStatus status;
  final DateTime? scheduledDepartureAt;
  final DateTime? eta;
  final DateTime? etaP90;
  final DateTime? actualArrivedAt;
  final String? originName;
  final String? destinationName;
  final GeoPointModel? origin;
  final GeoPointModel? destination;
  final double? distanceKm;
  final List<LatLng> plannedRoute;
  final List<LatLng> currentRoute;
  final TripGpsPing? latestGpsPing;

  const Trip({
    required this.id,
    this.shipmentId,
    this.vehicleId,
    this.driverId,
    required this.status,
    this.scheduledDepartureAt,
    this.eta,
    this.etaP90,
    this.actualArrivedAt,
    this.originName,
    this.destinationName,
    this.origin,
    this.destination,
    this.distanceKm,
    this.plannedRoute = const [],
    this.currentRoute = const [],
    this.latestGpsPing,
  });

  String get routeLabel {
    if (originName != null && destinationName != null) return '$originName → $destinationName';
    return originName ?? destinationName ?? 'Trip #$id';
  }

  factory Trip.fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(dynamic v) => v == null ? null : DateTime.tryParse(v.toString());
    return Trip(
      id: (json['trip_id'] as num).toInt(),
      shipmentId: (json['shipment_id'] as num?)?.toInt(),
      vehicleId: (json['vehicle_id'] as num?)?.toInt(),
      driverId: json['driver_id'] as String?,
      status: TripStatus.fromApi(json['status'] as String? ?? 'assigned'),
      scheduledDepartureAt: parseDate(json['scheduled_departure_at']),
      eta: parseDate(json['eta']),
      etaP90: parseDate(json['eta_p90']),
      actualArrivedAt: parseDate(json['actual_arrived_at']),
      originName: json['origin_name'] as String?,
      destinationName: json['destination_name'] as String?,
      origin: json['origin'] != null ? GeoPointModel.fromJson(json['origin'] as Map<String, dynamic>) : null,
      destination: json['destination'] != null
          ? GeoPointModel.fromJson(json['destination'] as Map<String, dynamic>)
          : null,
      distanceKm: (json['distance_km'] as num?)?.toDouble(),
      plannedRoute: GeoJson.lineString(json['planned_route_geom']),
      currentRoute: GeoJson.lineString(json['current_route_geom']),
      latestGpsPing: json['latest_gps_ping'] != null
          ? TripGpsPing.fromJson(json['latest_gps_ping'] as Map<String, dynamic>)
          : null,
    );
  }

  Trip copyWithStatus(TripStatus newStatus) => Trip(
        id: id,
        shipmentId: shipmentId,
        vehicleId: vehicleId,
        driverId: driverId,
        status: newStatus,
        scheduledDepartureAt: scheduledDepartureAt,
        eta: eta,
        etaP90: etaP90,
        actualArrivedAt: actualArrivedAt,
        originName: originName,
        destinationName: destinationName,
        origin: origin,
        destination: destination,
        distanceKm: distanceKm,
        plannedRoute: plannedRoute,
        currentRoute: currentRoute,
        latestGpsPing: latestGpsPing,
      );
}
