import 'package:flutter/material.dart';

/// Icon per the server's real DISRUPTION_TYPES enum (see
/// incidents.validation.js) — landslide, flood, road_damage,
/// bridge_damage, congestion, road_blockage, traffic_disruption, other.
IconData disruptionIcon(String type) {
  switch (type) {
    case 'landslide':
      return Icons.terrain_rounded;
    case 'flood':
      return Icons.water_drop_rounded;
    case 'road_damage':
      return Icons.add_road_rounded;
    case 'bridge_damage':
      return Icons.alt_route_rounded;
    case 'congestion':
    case 'traffic_disruption':
      return Icons.traffic_rounded;
    case 'road_blockage':
      return Icons.block_rounded;
    default:
      return Icons.warning_amber_rounded;
  }
}

/// Circular badge pin: type icon + status colour + glow. Active pins
/// pulse with an expanding ring (mirrors [StatusPill]'s pulsing dot,
/// scaled up for map use); the selected pin grows so it's obvious which
/// one opened the bottom sheet.
class DisruptionPin extends StatefulWidget {
  final Color color;
  final IconData icon;
  final bool pulse;
  final bool selected;
  const DisruptionPin({super.key, required this.color, required this.icon, this.pulse = false, this.selected = false});

  @override
  State<DisruptionPin> createState() => _DisruptionPinState();
}

class _DisruptionPinState extends State<DisruptionPin> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1600));

  @override
  void initState() {
    super.initState();
    if (widget.pulse) _c.repeat();
  }

  @override
  void didUpdateWidget(covariant DisruptionPin old) {
    super.didUpdateWidget(old);
    if (widget.pulse && !_c.isAnimating) _c.repeat();
    if (!widget.pulse && _c.isAnimating) _c.stop();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = widget.selected ? 44.0 : 34.0;
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => Stack(
        alignment: Alignment.center,
        children: [
          if (widget.pulse)
            Transform.scale(
              scale: 1 + _c.value * 1.5,
              child: Opacity(
                opacity: (1 - _c.value) * 0.45,
                child: Container(width: 34, height: 34, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
              ),
            ),
          AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOutBack,
            width: size,
            height: size,
            decoration: BoxDecoration(
              color: widget.color,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 2.5),
              boxShadow: [BoxShadow(color: widget.color.withValues(alpha: 0.6), blurRadius: 14, spreadRadius: 1)],
            ),
            child: Icon(widget.icon, color: Colors.white, size: size * 0.5),
          ),
        ],
      ),
    );
  }
}