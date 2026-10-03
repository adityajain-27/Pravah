import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

enum DisruptionStatus {
  confirmed,
  predicted,
  unverified,
  monitoring,
  resolved,
}

extension DisruptionStatusX on DisruptionStatus {
  Color get color {
    switch (this) {
      case DisruptionStatus.confirmed:
        return AppColors.confirmed;
      case DisruptionStatus.predicted:
        return AppColors.predicted;
      case DisruptionStatus.unverified:
        return AppColors.unverified;
      case DisruptionStatus.monitoring:
        return AppColors.monitoring;
      case DisruptionStatus.resolved:
        return AppColors.resolved;
    }
  }

  String get label {
    switch (this) {
      case DisruptionStatus.confirmed:
        return 'Confirmed';
      case DisruptionStatus.predicted:
        return 'Predicted';
      case DisruptionStatus.unverified:
        return 'Unverified';
      case DisruptionStatus.monitoring:
        return 'Monitoring';
      case DisruptionStatus.resolved:
        return 'Resolved';
    }
  }
}

class StatusPill extends StatelessWidget {
  final DisruptionStatus status;
  final bool pulse;

  const StatusPill({
    super.key,
    required this.status,
    this.pulse = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = status.color;

    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: 10,
        vertical: 4,
      ),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (pulse)
            Padding(
              padding: const EdgeInsets.only(right: 5),
              child: _PulsingDot(color: c),
            ),
          Text(
            status.label,
            style: TextStyle(
              color: c,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}

class _PulsingDot extends StatefulWidget {
  final Color color;

  const _PulsingDot({
    required this.color,
  });

  @override
  State<_PulsingDot> createState() => _PulsingDotState();
}

class _PulsingDotState extends State<_PulsingDot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final scale = 1 + (_controller.value * 0.8);
        final opacity =
            (1 - _controller.value).clamp(0.0, 1.0);

        return SizedBox(
          width: 8,
          height: 8,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Transform.scale(
                scale: scale,
                child: Opacity(
                  opacity: opacity,
                  child: Container(
                    decoration: BoxDecoration(
                      color: widget.color,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
              ),
              Container(
                width: 6,
                height: 6,
                decoration: BoxDecoration(
                  color: widget.color,
                  shape: BoxShape.circle,
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}