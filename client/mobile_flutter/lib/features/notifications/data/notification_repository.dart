import '../../../core/network/api_client.dart';
import '../../../shared/models/notification_item.dart';
import '../../../shared/models/alert.dart';

class NotificationRepository {
  final _api = ApiClient.instance;

  Future<List<NotificationItem>> listMine({int page = 1, int limit = 30}) async {
    final envelope = await _api.getPaginated<List<NotificationItem>>(
      '/notifications/me',
      query: {'page': page, 'limit': limit},
      parse: (data) => (data as List).map((e) => NotificationItem.fromJson(e as Map<String, dynamic>)).toList(),
    );
    return envelope.data;
  }

  Future<void> markRead(int id) {
    return _api.patch<void>('/notifications/$id/read', parse: (_) {});
  }
}

/// GET /alerts — the broader regional/system feed (not tied to one user),
/// surfaced alongside personal notifications on the Alerts tab.
class AlertRepository {
  final _api = ApiClient.instance;

  Future<List<AppAlert>> list({int page = 1, int limit = 30}) async {
    final envelope = await _api.getPaginated<List<AppAlert>>(
      '/alerts',
      query: {'page': page, 'limit': limit},
      parse: (data) => (data as List).map((e) => AppAlert.fromJson(e as Map<String, dynamic>)).toList(),
    );
    return envelope.data;
  }
}
