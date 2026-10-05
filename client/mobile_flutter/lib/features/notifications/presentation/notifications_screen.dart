import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/notification_item.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/widgets/pravaah_refresh_indicator.dart';
import '../../../shared/widgets/skeleton.dart';
import '../state/notification_providers.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final itemsAsync = ref.watch(notificationsControllerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Alerts')),
      body: PravaahRefreshIndicator(
        onRefresh: () => ref.read(notificationsControllerProvider.notifier).refresh(),
        child: itemsAsync.when(
          loading: () => ListView(
            padding: const EdgeInsets.all(20),
            children: const [SkeletonList(count: 5)],
          ),
          error: (err, _) => ListView(
            children: [
              const SizedBox(height: 120),
              Center(
                child: Column(
                  children: [
                    Text(err.toString(), style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: () => ref.read(notificationsControllerProvider.notifier).refresh(),
                      child: const Text('Retry'),
                    ),
                  ],
                ),
              ),
            ],
          ),
          data: (items) => items.isEmpty
              ? ListView(
                  children: const [
                    SizedBox(height: 160),
                    Center(child: Text("You're all caught up", style: TextStyle(color: AppColors.neutral400))),
                  ],
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 110),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (context, i) {
                    final item = items[i];
                    return Dismissible(
                      key: ValueKey(item.id),
                      direction: DismissDirection.endToStart,
                      confirmDismiss: (_) async {
                        if (!item.isRead) {
                          AppHaptics.confirm();
                          ref.read(notificationsControllerProvider.notifier).markRead(item.id);
                        }
                        return false; // stays in the list, styled as read — matches "mark read", not delete
                      },
                      background: Container(
                        alignment: Alignment.centerRight,
                        padding: const EdgeInsets.only(right: 20),
                        decoration: BoxDecoration(
                          color: AppColors.teal600.withValues(alpha: 0.9),
                          borderRadius: BorderRadius.circular(AppRadius.lg),
                        ),
                        child: const Icon(Icons.done_rounded, color: Colors.white),
                      ),
                      child: _NotificationTile(item: item),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class _NotificationTile extends StatelessWidget {
  final NotificationItem item;
  const _NotificationTile({required this.item});

  IconData get _icon {
    switch (item.alert?.type) {
      case 'blocked_road':
        return Icons.block_rounded;
      case 'high_risk':
        return Icons.warning_rounded;
      case 'delay':
        return Icons.schedule_rounded;
      case 'district_cutoff':
        return Icons.signal_wifi_off_rounded;
      default:
        return Icons.notifications_rounded;
    }
  }

  Color get _severityColor {
    switch (item.alert?.severity) {
      case 'emergency':
        return AppColors.confirmed;
      case 'critical':
        return AppColors.confirmed;
      case 'warning':
        return AppColors.predicted;
      default:
        return AppColors.monitoring;
    }
  }

  String get _title => alertTypeLabel(item.alert?.type ?? 'notification');

  String get _timeAgo {
    final diff = DateTime.now().difference(item.createdAt);
    if (diff.inMinutes < 1) return 'now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m';
    if (diff.inHours < 24) return '${diff.inHours}h';
    return '${diff.inDays}d';
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: item.isRead ? Colors.white : AppColors.teal50,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 14, offset: const Offset(0, 5))],
      ),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: _severityColor.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(11)),
            child: Icon(_icon, color: _severityColor, size: 18),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                const SizedBox(height: 2),
                Text(
                  '${item.channel.toUpperCase()} · ${item.status}',
                  style: const TextStyle(color: AppColors.neutral600, fontSize: 12),
                ),
              ],
            ),
          ),
          if (!item.isRead)
            Container(
              width: 8,
              height: 8,
              margin: const EdgeInsets.only(right: 8),
              decoration: BoxDecoration(color: AppColors.teal600, shape: BoxShape.circle),
            ),
          Text(_timeAgo, style: const TextStyle(color: AppColors.neutral400, fontSize: 11)),
        ],
      ),
    );
  }
}