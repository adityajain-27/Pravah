import 'package:flutter/material.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';

class _NotificationItem {
  final String title;
  final String subtitle;
  final String time;
  final IconData icon;
  const _NotificationItem(this.title, this.subtitle, this.time, this.icon);
}

final _items = [
  const _NotificationItem('New task assigned', 'Deliver medical kits — Bomdila PHC', '5m', Icons.assignment_rounded),
  const _NotificationItem('Disruption confirmed', 'Landslide on NH-13 near your route', '22m', Icons.warning_rounded),
  const _NotificationItem('Route updated', 'Alternate path suggested for Tawang leg', '1h', Icons.alt_route_rounded),
  const _NotificationItem('Report verified', 'Your field report earned +1 confidence', '3h', Icons.verified_rounded),
];

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final List<_NotificationItem> _visible = List.of(_items);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Alerts')),
      body: _visible.isEmpty
          ? const Center(
              child: Text("You're all caught up", style: TextStyle(color: AppColors.neutral400)),
            )
          : ListView.separated(
              padding: const EdgeInsets.all(20),
              itemCount: _visible.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (context, i) {
                final item = _visible[i];
                return Dismissible(
                  key: ValueKey(item.title + item.time),
                  direction: DismissDirection.endToStart,
                  onDismissed: (_) => setState(() => _visible.removeAt(i)),
                  background: Container(
                    alignment: Alignment.centerRight,
                    padding: const EdgeInsets.only(right: 20),
                    decoration: BoxDecoration(
                      color: AppColors.confirmed.withValues(alpha: 0.9),
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                    ),
                    child: const Icon(Icons.delete_outline_rounded, color: Colors.white),
                  ),
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                      boxShadow: [
                        BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 14, offset: const Offset(0, 5)),
                      ],
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(color: AppColors.teal50, borderRadius: BorderRadius.circular(11)),
                          child: Icon(item.icon, color: AppColors.teal600, size: 18),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(item.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                              const SizedBox(height: 2),
                              Text(item.subtitle, style: const TextStyle(color: AppColors.neutral600, fontSize: 12)),
                            ],
                          ),
                        ),
                        Text(item.time, style: const TextStyle(color: AppColors.neutral400, fontSize: 11)),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}
