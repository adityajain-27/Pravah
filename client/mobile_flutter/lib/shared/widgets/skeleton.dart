import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';

/// YouTube/Instagram-style shimmering placeholder instead of a bare spinner.
class SkeletonCard extends StatelessWidget {
  final double height;
  const SkeletonCard({super.key, this.height = 84});

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: AppColors.neutral100,
      highlightColor: Colors.white,
      child: Container(
        height: height,
        decoration: BoxDecoration(
          color: AppColors.neutral100,
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
      ),
    );
  }
}

class SkeletonList extends StatelessWidget {
  final int count;
  const SkeletonList({super.key, this.count = 4});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: List.generate(
        count,
        (i) => const Padding(
          padding: EdgeInsets.only(bottom: 12),
          child: SkeletonCard(),
        ),
      ),
    );
  }
}

/// A shimmering stand-in for a dark hero/glass card (active-trip card,
/// stat block) — same footprint as [SkeletonCard] but tuned for a dark
/// surface so it doesn't flash bright white over a gradient header.
class SkeletonHero extends StatelessWidget {
  final double height;
  const SkeletonHero({super.key, this.height = 130});

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: Colors.white.withValues(alpha: 0.06),
      highlightColor: Colors.white.withValues(alpha: 0.16),
      child: Container(
        height: height,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: Colors.white.withValues(alpha: 0.1)),
        ),
      ),
    );
  }
}

/// A row shaped like a list tile with an avatar/icon chip on the left —
/// used for profile/user-list loading states.
class SkeletonAvatarRow extends StatelessWidget {
  const SkeletonAvatarRow({super.key});

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: AppColors.neutral100,
      highlightColor: Colors.white,
      child: Row(
        children: [
          Container(width: 42, height: 42, decoration: const BoxDecoration(color: AppColors.neutral100, shape: BoxShape.circle)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(height: 12, width: 140, color: AppColors.neutral100),
                const SizedBox(height: 8),
                Container(height: 10, width: 90, color: AppColors.neutral100),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// A small pill-shaped shimmer — used where a [StatusPill] or chip would
/// normally sit while its data is still loading.
class SkeletonPill extends StatelessWidget {
  final double width;
  const SkeletonPill({super.key, this.width = 70});

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: AppColors.neutral100,
      highlightColor: Colors.white,
      child: Container(
        width: width,
        height: 20,
        decoration: BoxDecoration(color: AppColors.neutral100, borderRadius: BorderRadius.circular(999)),
      ),
    );
  }
}