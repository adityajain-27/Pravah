import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';
import '../../core/utils/haptics.dart';

/// Every pull-to-refresh in the app goes through this instead of a raw
/// `RefreshIndicator` — same brand teal spinner-on-white puck everywhere,
/// plus a haptic tick the moment the pull crosses the trigger threshold
/// (not on every frame — [NotificationListener] below fires that once
/// per gesture) so the release feels intentional rather than silent.
class PravaahRefreshIndicator extends StatefulWidget {
  final Widget child;
  final Future<void> Function() onRefresh;

  const PravaahRefreshIndicator({super.key, required this.child, required this.onRefresh});

  @override
  State<PravaahRefreshIndicator> createState() => _PravaahRefreshIndicatorState();
}

class _PravaahRefreshIndicatorState extends State<PravaahRefreshIndicator> {
  bool _armed = false;

  @override
  Widget build(BuildContext context) {
    return NotificationListener<OverscrollIndicatorNotification>(
      onNotification: (notification) {
        notification.disallowIndicator(); // suppress the stock glow so only our puck shows
        return false;
      },
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) {
          if (n is ScrollUpdateNotification && n.metrics.axis == Axis.vertical) {
            final overscroll = n.metrics.pixels < 0 ? -n.metrics.pixels : 0.0;
            final crossed = overscroll > 72;
            if (crossed && !_armed) {
              _armed = true;
              AppHaptics.refresh();
            } else if (!crossed && _armed && overscroll < 8) {
              _armed = false;
            }
          }
          return false;
        },
        child: RefreshIndicator(
          onRefresh: widget.onRefresh,
          color: AppColors.teal600,
          backgroundColor: Colors.white,
          strokeWidth: 2.4,
          displacement: 48,
          child: widget.child,
        ),
      ),
    );
  }
}