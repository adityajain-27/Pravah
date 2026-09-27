import 'package:dio/dio.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../shared/models/trip.dart';

/// Truck route geometry, straight from OSRM (via the backend router proxy,
/// falling back to the public OSRM demo server exactly like
/// client/mobile/src/services/routerService.ts does for the same reason:
/// the field app should still draw *a* line even if router.pravah-ner.tech
/// is briefly down, rather than showing an empty map).
///
/// This is a plain, unauthenticated Dio call to Env.routerUrl — it does not
/// go through ApiClient, which is bound to Env.apiBaseUrl and attaches the
/// user's bearer token (the router has nothing to do with auth).
class RouterRepository {
  final Dio _dio = Dio(BaseOptions(connectTimeout: const Duration(seconds: 10), receiveTimeout: const Duration(seconds: 10)));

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
      final points = _decode(res.data);
      if (points.isNotEmpty) return points;
    } catch (_) {
      // fall through to the public OSRM mirror below
    }

    try {
      final res = await _dio.get(
        'https://router.project-osrm.org/route/v1/driving/$coordinates',
        queryParameters: {'overview': 'full', 'geometries': 'geojson'},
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