import 'dart:ui';
import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';

/// Two or three large, heavily-blurred colour blobs behind the content —
/// the ambient-glow background pattern used across premium dark-themed
/// apps (Linear, Arc, Raycast). Purely decorative; sits behind whatever
/// [child] the screen provides, which should have its own transparent
/// scaffold background to let it show through.
class AmbientBackground extends StatelessWidget {
  final Widget child;
  final List<Color> blobColors;

  const AmbientBackground({
    super.key,
    required this.child,
    this.blobColors = const [AppColors.teal500, AppColors.violetGlow],
  });

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        Container(color: AppColors.deepNavy),
        Positioned(
          top: -120,
          left: -80,
          child: _Blob(color: blobColors[0], size: 280),
        ),
        Positioned(
          bottom: -140,
          right: -100,
          child: _Blob(color: blobColors.length > 1 ? blobColors[1] : blobColors[0], size: 320),
        ),
        child,
      ],
    );
  }
}

class _Blob extends StatelessWidget {
  final Color color;
  final double size;
  const _Blob({required this.color, required this.size});

  @override
  Widget build(BuildContext context) {
    return ImageFiltered(
      imageFilter: ImageFilter.blur(sigmaX: 90, sigmaY: 90),
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(shape: BoxShape.circle, color: color.withValues(alpha: 0.35)),
      ),
    );
  }
}
