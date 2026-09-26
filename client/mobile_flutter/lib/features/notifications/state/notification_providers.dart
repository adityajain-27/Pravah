import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/socket_service.dart';
import '../../../shared/models/notification_item.dart';
import '../../../shared/models/alert.dart';
import '../data/notification_repository.dart';

final notificationRepositoryProvider = Provider((ref) => NotificationRepository());
final alertRepositoryProvider = Provider((ref) => AlertRepository());

/// Personal notifications — re-fetches on a live "notification:new" push
/// (ws.emitter.js) so a newly dispatched trip or a nearby alert shows up
/// without waiting for a manual refresh.
final myNotificationsProvider = FutureProvider.autoDispose<List<NotificationItem>>((ref) async {
  final socket = ref.watch(socketServiceProvider);
  final sub = socket.onNotification.listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);
  return ref.watch(notificationRepositoryProvider).listMine();
});

final unreadNotificationCountProvider = Provider.autoDispose<AsyncValue<int>>((ref) {
  final notifications = ref.watch(myNotificationsProvider);
  return notifications.whenData((list) => list.where((n) => !n.isRead).length);
});

/// Regional/system alert feed for the Alerts tab's second section.
final regionalAlertsProvider = FutureProvider.autoDispose<List<AppAlert>>((ref) async {
  final socket = ref.watch(socketServiceProvider);
  final sub = socket.onAlert.listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);
  return ref.watch(alertRepositoryProvider).list();
});

class NotificationActions {
  final Ref ref;
  NotificationActions(this.ref);

  Future<void> markRead(int id) async {
    await ref.read(notificationRepositoryProvider).markRead(id);
    ref.invalidate(myNotificationsProvider);
  }
}

final notificationActionsProvider = Provider((ref) => NotificationActions(ref));
