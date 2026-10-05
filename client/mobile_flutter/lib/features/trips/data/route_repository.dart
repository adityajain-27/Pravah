import 'package:dio/dio.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../shared/models/route_plan.dart';

class RouteException implements Exception {
  final String message;
  const RouteException(this.message);
  @override
  String toString() => message;
}

/// Talks to `router/api/routes/route.py`'s own `/route` endpoint — a
/// thin, unauthenticated proxy in front of OSRM that also injects
/// terrain risk_summary per route. Bare Dio on purpose: the router lives
/// on a different host (Env.routerUrl) and needs no bearer token.
class RouteRepository {
  final _dio = Dio(BaseOptions(
    baseUrl: Env.routerUrl,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 15),
  ));

  Future<RoutePlan> getRoute({required LatLng from, required LatLng to}) async {
    final coordinates = '${from.longitude},${from.latitude};${to.longitude},${to.latitude}';
    try {
      final res = await _dio.get('/route', queryParameters: {
        'coordinates': coordinates,
        'overview': 'full',
        'geometries': 'geojson',
        'steps': true,
        'annotations': true,
      });
      return RoutePlan.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      final body = e.response?.data?.toString() ?? '';
      if (code == 503 || code == 502 || code == 504) {
        throw const RouteException('Routing service is temporarily unavailable. Please try again in a minute.');
      }
      if (code == 400 || body.contains('NoSegment') || body.contains('NoRoute')) {
        throw const RouteException('No road route found here. Routing covers North-East India only.');
      }
      if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout) {
        throw const RouteException('Could not reach the routing service. Check your internet connection.');
      }
      throw const RouteException('Could not build a route. Please try again.');
    }
  }
}