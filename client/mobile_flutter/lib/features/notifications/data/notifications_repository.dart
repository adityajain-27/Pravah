import '../../../core/network/api_client.dart';
import '../../../shared/models/notification_item.dart';

class NotificationsRepository {
  final _dio = ApiClient.instance.dio;

  Future<({List<NotificationItem> items, int total, bool hasNext})> listMine({
    int page = 1,
    int limit = 20,
  }) {
    return apiCall(() async {
      final res = await _dio.get('/notifications/me', queryParameters: {'page': page, 'limit': limit});
      final data = res.data['data'] as List;
      final meta = res.data['meta'] as Map<String, dynamic>;
      return (
        items: data.map((e) => NotificationItem.fromJson(e as Map<String, dynamic>)).toList(),
        total: meta['total'] as int,
        hasNext: meta['hasNext'] as bool,
      );
    });
  }

  Future<void> markRead(int id) {
    return apiCall(() async {
      await _dio.patch('/notifications/$id/read');
    });
  }
}
