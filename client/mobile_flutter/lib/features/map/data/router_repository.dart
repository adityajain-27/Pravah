import 'package:dio/dio.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../shared/models/trip.dart';

/// Truck route geometry from OSRM via the backend router proxy
/// (Env.routerUrl). No third-party fallback: driver coordinates are only
/// ever sent to our own router, never to a public demo server.
///
/// Plain, unauthenticated Dio call — it does not go through ApiClient,
/// which is bound to Env.apiBaseUrl and attaches the bearer token.
class RouterRepository {
  final Dio _dio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
    ),
  );

  Future<List<LatLng>> getRoute(TripEndpoint origin, TripEndpoint destination) async {
    final coordinates = '${origin.lng},${origin.lat};${destination.lng},${destination.lat}';

    try {
      final res = await _dio.get(
        '${Env.routerUrl}/route',
        queryParameters: {
          'coordinates': coordinates,
          'overview': 'full',
          'geometries': 'geojson',
        },
      );
      return _decode(res.data);
    } catch (_) {
      return const [];
    }
  }

  List<LatLng> _decode(dynamic data) {
    if (data is! Map) return const [];
    final routes = data['routes'];
    if (routes is! List || routes.isEmpty) return const [];
    final geometry = (routes.first as Map)['geometry'];
    if (geometry is! Map) return const [];
    final coords = geometry['coordinates'];
    if (coords is! List) return const [];
    return coords
        .whereType<List>()
        .where((pair) => pair.length >= 2)
        .map((pair) => LatLng((pair[1] as num).toDouble(), (pair[0] as num).toDouble()))
        .toList();
  }
}