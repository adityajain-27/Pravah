import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/theme/app_colors.dart';

class RouteFlowLayer extends StatefulWidget {
  final List<LatLng> points;
  const RouteFlowLayer({super.key, required this.points});

  @override
  State<RouteFlowLayer> createState() => _RouteFlowLayerState();
}

class _RouteFlowLayerState extends State<RouteFlowLayer> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(seconds: 7))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pts = widget.points;
    if (pts.length < 2) return const SizedBox.shrink();
    const dots = 7;
    return AnimatedBuilder(
      animation: _c,
      builder: (_, __) => MarkerLayer(
        markers: [
          for (var i = 0; i < dots; i++)
            Marker(
              point: pts[(((_c.value + i / dots) % 1.0) * (pts.length - 1)).floor()],
              width: 12,
              height: 12,
              child: Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [BoxShadow(color: AppColors.teal400.withValues(alpha: 0.9), blurRadius: 10, spreadRadius: 1)],
                ),
              ),
            ),
        ],
      ),
    );
  }
}