import '../../../core/network/api_client.dart';
import '../../../shared/models/disruption.dart';

/// GET /disruptions — public (incidents.routes.js has no requireAuth on
/// this one; it's the same feed the marketing site's live map reads), so
/// this works even mid-token-refresh.
class DisruptionRepository {
  final _api = ApiClient.instance;

  Future<List<Disruption>> list({
    DisruptionLifecycle? status,
    DisruptionType? type,
    double? minConfidence,
    int page = 1,
    int limit = 100,
  }) async {
    final envelope = await _api.getPaginated<List<Disruption>>(
      '/disruptions',
      query: {
        'page': page,
        'limit': limit,
        if (status != null) 'status': status.name,
        if (minConfidence != null) 'min_confidence': minConfidence,
      },
      parse: (data) => (data as List).map((e) => Disruption.fromJson(e as Map<String, dynamic>)).toList(),
    );
    return envelope.data;
  }
}
