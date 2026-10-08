import 'dart:ui';
import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';
import 'video_background.dart';

/// Two or three large, heavily-blurred colour blobs behind the content —
/// the ambient-glow background pattern used across premium dark-themed
/// apps (Linear, Arc, Raycast). Purely decorative; sits behind whatever
/// [child] the screen provides, which should have its own transparent
/// scaffold background to let it show through.
class AmbientBackground extends StatelessWidget {
  final Widget child;
  final List<Color>? blobColors;

  /// Optional real photo (one of the NER-highway shots in
  /// assets/images/) shown faint and dark-scrimmed behind the blobs —
  /// same "photo + gradient + brand mark" language as the marketing
  /// banner, dialled down so it reads as texture, not a competing image.
  final String? backgroundImage;

  /// Optional bundled clip (assets/videos/) shown in place of
  /// [backgroundImage] once it's ready — [backgroundImage] still renders
  /// underneath as the poster while the video loads.
  final String? backgroundVideo;

  const AmbientBackground({
    super.key,
    required this.child,
    this.blobColors,
    this.backgroundImage,
    this.backgroundVideo,
  });

  @override
  Widget build(BuildContext context) {
    final colors = blobColors ?? [
      AppColors.teal500,
      AppColors.violetGlow,
    ];

    return Stack(
      fit: StackFit.expand,
      children: [
        Container(color: AppColors.deepNavy),
        if (backgroundVideo != null)
          VideoBackground(
            asset: backgroundVideo!,
            poster: backgroundImage,
            opacity: 0.55,
          )
        else if (backgroundImage != null)
          Opacity(
            opacity: 0.22,
            child: Image.asset(backgroundImage!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox.shrink()),
          ),
        if (backgroundImage != null || backgroundVideo != null)
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  AppColors.deepNavy,
                  Colors.transparent,
                  AppColors.deepNavy,
                ],
                stops: [0, 0.5, 1],
              ),
            ),
          ),
        Positioned(
          top: -120,
          left: -80,
          child: _Blob(color: colors[0], size: 280),
        ),
        Positioned(
          bottom: -140,
          right: -100,
          child: _Blob(
            color: colors.length > 1 ? colors[1] : colors[0],
            size: 320,
          ),
        ),
        child,
      ],
    );
  }
}

class _Blob extends StatelessWidget {
  final Color color;
  final double size;

  const _Blob({
    required this.color,
    required this.size,
  });

  @override
  Widget build(BuildContext context) {
    return ImageFiltered(
      imageFilter: ImageFilter.blur(sigmaX: 90, sigmaY: 90),
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: color.withValues(alpha: 0.35),
        ),
      ),
    );
  }
}

