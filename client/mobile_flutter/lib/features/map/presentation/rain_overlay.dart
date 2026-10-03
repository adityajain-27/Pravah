import 'dart:math' as math;
import 'package:flutter/material.dart';

class RainOverlay extends StatefulWidget {
  final int drops;
  const RainOverlay({super.key, this.drops = 120});

  @override
  State<RainOverlay> createState() => _RainOverlayState();
}

class _RainOverlayState extends State<RainOverlay> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat();
  late final List<_Drop> _drops = () {
    final r = math.Random(7);
    return List.generate(
      widget.drops,
      (_) => _Drop(r.nextDouble(), r.nextDouble(), 10 + r.nextDouble() * 16, (1 + r.nextInt(2)).toDouble()),
    );
  }();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _c,
        builder: (_, __) => CustomPaint(size: Size.infinite, painter: _RainPainter(_c.value, _drops)),
      ),
    );
  }
}

class _Drop {
  final double x, y, len, speed;
  const _Drop(this.x, this.y, this.len, this.speed);
}

class _RainPainter extends CustomPainter {
  final double t;
  final List<_Drop> drops;
  _RainPainter(this.t, this.drops);

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = Colors.white.withValues(alpha: 0.30)
      ..strokeWidth = 1.2
      ..strokeCap = StrokeCap.round;
    for (final d in drops) {
      final prog = (d.y + t * d.speed) % 1.0;
      final y = prog * size.height;
      final x = (d.x * size.width + prog * 40) % size.width;
      canvas.drawLine(Offset(x, y), Offset(x - 3, y - d.len), p);
    }
  }

  @override
  bool shouldRepaint(covariant _RainPainter old) => true;
}