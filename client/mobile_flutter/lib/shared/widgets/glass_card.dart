import 'dart:ui';
import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';

/// A frosted-glass panel: backdrop blur + translucent fill + a thin
/// light border to catch the edge like real glass. Use `onDark: true`
/// over hero/dark surfaces (subtle white tint), `onDark: false` over
/// light backgrounds (e.g. floating over the map).
class GlassCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final bool onDark;
  final double blur;

  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.radius = AppRadius.lg,
    this.onDark = true,
    this.blur = 18,
  });

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            color: onDark ? Colors.white.withValues(alpha: 0.08) : Colors.white.withValues(alpha: 0.65),
            borderRadius: BorderRadius.circular(radius),
            border: Border.all(
              color: onDark ? Colors.white.withValues(alpha: 0.14) : Colors.white.withValues(alpha: 0.8),
              width: 1,
            ),
          ),
          child: child,
        ),
      ),
    );
  }
}
