import '../../../core/network/api_client.dart';

/// A single queued ping, shaped exactly like `pingBody` in
/// gps.validation.js — client-generated fields only, nothing the server
/// computes.
class GpsPingDraft {
  final int vehicleId;
  final int? tripId;
  final DateTime ts;
  final double lat;
  final double lng;
  final double? speedKmh;
  final String eventType; // moving|stopped_too_long|off_route|delivered

  const GpsPingDraft({
    required this.vehicleId,
    required this.ts,
    required this.lat,
    required this.lng,
    this.tripId,
    this.speedKmh,
    this.eventType = 'moving',
  });

  Map<String, dynamic> toJson() => {
        'vehicle_id': vehicleId,
        if (tripId != null) 'trip_id': tripId,
        'ts': ts.toUtc().toIso8601String(),
        'lat': lat,
        'lng': lng,
        if (speedKmh != null) 'speed_kmh': speedKmh,
        'event_type': eventType,
      };
}

/// requireRole("driver", "admin") on both endpoints — only the driver
/// whose vehicle it is (or an admin) can post pings; a fleet viewer role
/// (logistician etc.) reads via GET /gps/vehicles/:id/latest instead,
/// which this app doesn't need since it never shows other drivers' fleets.
class GpsRepository {
  final _dio = ApiClient.instance.dio;

  Future<void> sendPing(GpsPingDraft ping) {
    return apiCall(() async {
      await _dio.post('/gps/pings', data: ping.toJson());
    });
  }

  /// Batch cap is 500/request server-side (gps.validation.js) — this is
  /// the flush path for pings queued while the phone had no signal.
  Future<void> sendBatch(List<GpsPingDraft> pings) {
    if (pings.isEmpty) return Future.value();
    return apiCall(() async {
      await _dio.post('/gps/pings/batch', data: {
        'pings': pings.take(500).map((p) => p.toJson()).toList(),
      });
    });
  }
}
