import '../../../core/network/api_client.dart';
import '../../../shared/models/disruption.dart';

/// GET /disruptions is public — incidents.routes.js mounts list/getById
/// with no requireAuth at all ("a disruption's status/confidence is
/// public-safety information, not gated behind a login"). Still sent
/// through the authenticated Dio instance so a logged-in citizen/driver
/// gets the same client either way; the endpoint just doesn't require it.
class DisruptionsRepository {
  final _dio = ApiClient.instance.dio;

  Future<({List<Disruption> disruptions, int total})> list({
    int page = 1,
    int limit = 50,
    int? zoneId,
    String? type,
    String? status,
    double? minConfidence,
  }) {
    return apiCall(() async {
      final res = await _dio.get('/disruptions', queryParameters: {
        'page': page,
        'limit': limit,
        if (zoneId != null) 'zone_id': zoneId,
        if (type != null) 'type': type,
        if (status != null) 'status': status,
        if (minConfidence != null) 'min_confidence': minConfidence,
      });
      final data = res.data['data'] as List;
      final meta = res.data['meta'] as Map<String, dynamic>;
      return (
        disruptions: data.map((e) => Disruption.fromJson(e as Map<String, dynamic>)).toList(),
        total: meta['total'] as int,
      );
    });
  }
}
