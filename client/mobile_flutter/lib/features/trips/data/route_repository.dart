import 'package:dio/dio.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../shared/models/route_plan.dart';

/// Talks to `router/api/routes/route.py`'s own `/route` endpoint — a
/// thin, unauthenticated proxy in front of OSRM that also injects
/// terrain risk_summary per route. Deliberately a bare Dio here, not
/// ApiClient.instance: the router service lives on a different host
/// (Env.routerUrl) than the main API and needs no bearer token
/// (route.py has no auth dependency at all — see main.py's
/// include_router calls, no Depends() on any of them).
class RouteRepository {
  final _dio = Dio(BaseOptions(baseUrl: Env.routerUrl, connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 15)));

  Future<RoutePlan> getRoute({required LatLng from, required LatLng to}) async {
    final coordinates = '${from.longitude},${from.latitude};${to.longitude},${to.latitude}';
    final res = await _dio.get('/route', queryParameters: {
      'coordinates': coordinates,
      'overview': 'full',
      'geometries': 'geojson',
      'steps': true,
      'annotations': true,
    });
    return RoutePlan.fromJson(res.data as Map<String, dynamic>);
  }
}