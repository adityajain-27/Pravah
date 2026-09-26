import '../../../core/network/api_client.dart';

/// POST /gps/pings(/batch) — matches gps.validation.js#pingBody exactly.
/// driver-only (gps.routes.js), and gps.service.js checks the ping's
/// vehicle_id/trip_id actually belong to the calling driver before
/// accepting it — this repo just shapes the payload, ownership is the
/// server's job.
class GpsRepository {
  final _api = ApiClient.instance;

  Map<String, dynamic> _pingJson({
    required int vehicleId,
    int? tripId,
    required DateTime ts,
    required double lat,
    required double lng,
    double? speedKmh,
    String eventType = 'moving',
  }) => {
        'vehicle_id': vehicleId,
        if (tripId != null) 'trip_id': tripId,
        'ts': ts.toUtc().toIso8601String(),
        'lat': lat,
        'lng': lng,
        if (speedKmh != null) 'speed_kmh': speedKmh,
        'event_type': eventType,
      };

  Future<void> sendPing({
    required int vehicleId,
    int? tripId,
    required DateTime ts,
    required double lat,
    required double lng,
    double? speedKmh,
    String eventType = 'moving',
  }) {
    return _api.post<void>(
      '/gps/pings',
      data: _pingJson(
        vehicleId: vehicleId, tripId: tripId, ts: ts, lat: lat, lng: lng, speedKmh: speedKmh, eventType: eventType,
      ),
      parse: (_) {},
    );
  }

  /// Each queued item is exactly the map shape `_pingJson` builds — the
  /// offline queue stores these directly, so this can replay them verbatim.
  Future<void> sendBatch(List<Map<String, dynamic>> pings) {
    return _api.post<void>('/gps/pings/batch', data: {'pings': pings}, parse: (_) {});
  }

  Map<String, dynamic> buildPingJson({
    required int vehicleId,
    int? tripId,
    required DateTime ts,
    required double lat,
    required double lng,
    double? speedKmh,
    String eventType = 'moving',
  }) => _pingJson(vehicleId: vehicleId, tripId: tripId, ts: ts, lat: lat, lng: lng, speedKmh: speedKmh, eventType: eventType);
}
