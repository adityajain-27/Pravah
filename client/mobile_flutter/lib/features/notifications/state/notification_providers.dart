import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/models/notification_item.dart';
import '../data/notifications_repository.dart';

final notificationsRepositoryProvider = Provider((ref) => NotificationsRepository());

/// Owns the list so mark-read can update it optimistically in place
/// (matching the swipe-to-dismiss gesture the UI already had) instead of
/// re-fetching the whole page after every tap.
class NotificationsController extends StateNotifier<AsyncValue<List<NotificationItem>>> {
  NotificationsController(this._repo) : super(const AsyncLoading()) {
    refresh();
  }

  final NotificationsRepository _repo;

  Future<void> refresh() async {
    state = const AsyncLoading();
    try {
      final result = await _repo.listMine(limit: 50);
      state = AsyncData(result.items);
    } catch (err, st) {
      state = AsyncError(err, st);
    }
  }

  Future<void> markRead(int id) async {
    final current = state.valueOrNull;
    if (current == null) return;
    // Optimistic update — the swipe gesture should feel instant; a
    // failure just gets silently corrected on the next refresh.
    state = AsyncData([
      for (final n in current)
        if (n.id == id) n.copyWith(readAt: DateTime.now()) else n,
    ]);
    try {
      await _repo.markRead(id);
    } catch (_) {
      // best-effort — next pull-to-refresh will reconcile
    }
  }
}

final notificationsControllerProvider =
    StateNotifierProvider.autoDispose<NotificationsController, AsyncValue<List<NotificationItem>>>((ref) {
  return NotificationsController(ref.watch(notificationsRepositoryProvider));
});

final unreadNotificationCountProvider = Provider.autoDispose<int>((ref) {
  final items = ref.watch(notificationsControllerProvider).valueOrNull ?? const [];
  return items.where((n) => !n.isRead).length;
});
