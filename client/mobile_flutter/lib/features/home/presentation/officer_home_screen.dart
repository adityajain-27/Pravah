import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/field_report.dart';
import '../../../shared/models/user.dart';
import '../../../shared/widgets/animated_counter.dart';
import '../../../shared/widgets/glass_card.dart';
import '../../../shared/widgets/skeleton.dart';
import '../../../shared/widgets/pravaah_refresh_indicator.dart';
import '../../../shared/widgets/video_background.dart';
import '../../map/state/disruption_providers.dart';
import '../../reports/state/report_providers.dart';

class OfficerHomeScreen extends ConsumerWidget {
  final AppUser user;
  const OfficerHomeScreen({super.key, required this.user});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pendingAsync = ref.watch(pendingReportsProvider);
    final activeDisruptionsAsync = ref.watch(disruptionsListProvider(const DisruptionsQuery(status: 'active')));
    final resolvedDisruptionsAsync =
        ref.watch(disruptionsListProvider(const DisruptionsQuery(status: 'resolved')));

    return Scaffold(
      backgroundColor: AppColors.terrain,
      body: PravaahRefreshIndicator(
        onRefresh: () async {
          ref.invalidate(pendingReportsProvider);
          ref.invalidate(disruptionsListProvider);
          await ref.read(pendingReportsProvider.future);
        },
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Container(
                clipBehavior: Clip.antiAlias,
                decoration: const BoxDecoration(
                  gradient: AppColors.heroGradient,
                  borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
                ),
                child: Stack(
                  children: [
                    const Positioned.fill(
                      child: VideoBackground(
                        asset: 'assets/videos/officer.mp4',
                        poster: 'assets/images/feature_hairpin.jpg',
                        opacity: 0.35,
                      ),
                    ),
                    SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${user.role.label} console',
                                  style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12.5),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  user.name,
                                  style: const TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                            Container(
                              width: 46,
                              height: 46,
                              decoration: BoxDecoration(
                                gradient: AppColors.auroraGradient,
                                shape: BoxShape.circle,
                                boxShadow: [BoxShadow(color: AppColors.violetGlow.withValues(alpha: 0.4), blurRadius: 16)],
                              ),
                              child: const Icon(Icons.shield_outlined, color: Colors.white, size: 20),
                            ),
                          ],
                        ).animate().fadeIn(duration: 450.ms).slideY(begin: -0.1, end: 0),
                        const SizedBox(height: 22),
                        GlassCard(
                          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
                          child: Row(
                            children: [
                              Expanded(
                                child: _HeroStat(
                                  value: pendingAsync.valueOrNull?.length ?? 0,
                                  loading: pendingAsync.isLoading,
                                  label: 'To verify',
                                  color: AppColors.predicted,
                                ),
                              ),
                              _VerticalDivider(),
                              Expanded(
                                child: _HeroStat(
                                  value: activeDisruptionsAsync.valueOrNull?.length ?? 0,
                                  loading: activeDisruptionsAsync.isLoading,
                                  label: 'Active',
                                  color: AppColors.confirmed,
                                ),
                              ),
                              _VerticalDivider(),
                              Expanded(
                                child: _HeroStat(
                                  value: resolvedDisruptionsAsync.valueOrNull?.length ?? 0,
                                  loading: resolvedDisruptionsAsync.isLoading,
                                  label: 'Resolved',
                                  color: AppColors.resolved,
                                ),
                              ),
                            ],
                          ),
                        ).animate().fadeIn(delay: 140.ms, duration: 450.ms).slideY(begin: 0.06, end: 0),
                      ],
                    ),
                  ),
                ),
                  ],
                ),
              ),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 22, 20, 8),
                child: Text('Verification queue', style: Theme.of(context).textTheme.titleMedium),
              ),
            ),
            pendingAsync.when(
              loading: () => SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 110),
                sliver: SliverToBoxAdapter(child: SkeletonList(count: 4)),
              ),
              error: (err, _) => SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 110),
                sliver: SliverToBoxAdapter(
                  child: Center(
                    child: Column(
                      children: [
                        Text(err.toString(), style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                        TextButton(onPressed: () => ref.invalidate(pendingReportsProvider), child: const Text('Retry')),
                      ],
                    ),
                  ),
                ),
              ),
              data: (reports) => reports.isEmpty
                  ? SliverPadding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 110),
                      sliver: SliverToBoxAdapter(
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 24),
                            child: Text("You're all caught up", style: TextStyle(color: AppColors.neutral400)),
                          ),
                        ),
                      ),
                    )
                  : SliverPadding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 110),
                      sliver: SliverList(
                        delegate: SliverChildBuilderDelegate(
                          (context, i) => Padding(
                            padding: EdgeInsets.only(bottom: i == reports.length - 1 ? 0 : 10),
                            child: _QueueCard(report: reports[i])
                                .animate()
                                .fadeIn(delay: (70 * i).ms, duration: 320.ms)
                                .slideX(begin: 0.05, end: 0),
                          ),
                          childCount: reports.length,
                        ),
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _VerticalDivider extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(width: 1, height: 34, color: Colors.white.withValues(alpha: 0.12));
  }
}

class _HeroStat extends StatelessWidget {
  final int value;
  final bool loading;
  final String label;
  final Color color;
  const _HeroStat({required this.value, required this.loading, required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        loading
            ? SizedBox(
                height: 22,
                width: 22,
                child: CircularProgressIndicator(strokeWidth: 2, color: color.withValues(alpha: 0.7)),
              )
            : AnimatedCounter(
                value: value,
                style: TextStyle(color: color, fontSize: 22, fontWeight: FontWeight.w800),
              ),
        const SizedBox(height: 3),
        Text(label, style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 10.5)),
      ],
    );
  }
}

class _QueueCard extends StatelessWidget {
  final FieldReport report;
  const _QueueCard({required this.report});

  Color get _severityColor {
    switch (report.severity) {
      case 'critical':
        return AppColors.confirmed;
      case 'high':
        return AppColors.predicted;
      case 'medium':
        return AppColors.monitoring;
      default:
        return AppColors.unverified;
    }
  }

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(AppRadius.lg),
      onTap: () => context.push('/report/${report.id}'),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 16, offset: const Offset(0, 6))],
        ),
        child: Row(
          children: [
            Container(
              width: 4,
              height: 40,
              decoration: BoxDecoration(color: _severityColor, borderRadius: BorderRadius.circular(999)),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${fieldReportTypeLabel(report.type)} · ${report.severity[0].toUpperCase()}${report.severity.substring(1)}',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    report.capturedAt.toLocal().toString().split('.').first,
                    style: const TextStyle(color: AppColors.neutral600, fontSize: 11.5),
                  ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, color: AppColors.neutral400),
          ],
        ),
      ),
    );
  }
}