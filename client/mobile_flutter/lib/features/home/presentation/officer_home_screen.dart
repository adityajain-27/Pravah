import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/database/app_database.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_images.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/field_report.dart';
import '../../../shared/models/user.dart';
import '../../../shared/widgets/animated_counter.dart';
import '../../../shared/widgets/glass_card.dart';
import '../../../shared/widgets/skeleton.dart';
import '../../../shared/widgets/safe_asset_image.dart';
import '../../../shared/widgets/pravaah_refresh_indicator.dart';
import '../../../shared/widgets/video_background.dart';
import '../../map/state/disruption_providers.dart';
import '../../reports/state/report_providers.dart';

String _ago(DateTime t) {
  final d = DateTime.now().difference(t.toLocal());
  if (d.inMinutes < 1) return 'Just now';
  if (d.inMinutes < 60) return '${d.inMinutes}m ago';
  if (d.inHours < 24) return '${d.inHours}h ago';
  return '${d.inDays}d ago';
}

String _cap(String s) => s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';

/// Field Officer home. This used to show the whole district's verification
/// queue — that now lives on the web command center. Here an officer sees
/// only their OWN submissions and what happened to them.
class OfficerHomeScreen extends ConsumerWidget {
  final AppUser user;
  const OfficerHomeScreen({super.key, required this.user});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mineAsync = ref.watch(myReportsProvider);
    final queued = ref.watch(queuedReportsProvider).valueOrNull ?? const <QueuedFieldReport>[];
    final activeAsync = ref.watch(disruptionsListProvider(const DisruptionsQuery(status: 'active')));
    final resolvedAsync = ref.watch(disruptionsListProvider(const DisruptionsQuery(status: 'resolved')));

    final mine = mineAsync.valueOrNull ?? const <FieldReport>[];
    final sent = mine.length + queued.length;
    final inReview = mine.where((r) => r.status == FieldReportStatus.pending).length + queued.length;
    final confirmedN = mine.where((r) => r.status == FieldReportStatus.confirmed).length;
    final rejectedN = mine.where((r) => r.status == FieldReportStatus.rejected).length;
    final statsLoading = mineAsync.isLoading && mineAsync.valueOrNull == null;

    final cards = <Widget>[
      for (final q in queued) _QueuedCard(report: q),
      for (final r in mine) _MyReportCard(report: r),
    ];

    return Scaffold(
      backgroundColor: AppColors.terrain,
      body: PravaahRefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myReportsProvider);
          ref.invalidate(disruptionsListProvider);
          try {
            await ref.read(myReportsProvider.future);
          } catch (_) {}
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
                        poster: AppImages.featureHairpin,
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
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Field Officer · your reports',
                                        style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12.5),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        user.name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.w800),
                                      ),
                                    ],
                                  ),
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
                              padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 4),
                              child: Row(
                                children: [
                                  Expanded(child: _HeroStat(value: sent, loading: statsLoading, label: 'Sent', color: Colors.white)),
                                  _VerticalDivider(),
                                  Expanded(child: _HeroStat(value: inReview, loading: statsLoading, label: 'In review', color: AppColors.predicted)),
                                  _VerticalDivider(),
                                  Expanded(child: _HeroStat(value: confirmedN, loading: statsLoading, label: 'Confirmed', color: const Color(0xFF4ADE80))),
                                  _VerticalDivider(),
                                  Expanded(child: _HeroStat(value: rejectedN, loading: statsLoading, label: 'Rejected', color: const Color(0xFFF87171))),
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

            // --- Report CTA ---
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                child: _ReportCta(onTap: () => context.go('/report'))
                    .animate()
                    .fadeIn(delay: 200.ms, duration: 400.ms)
                    .slideY(begin: 0.05, end: 0),
              ),
            ),

            // --- Network pulse ---
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                child: Row(
                  children: [
                    Expanded(
                      child: _PulseTile(
                        icon: Icons.warning_amber_rounded,
                        color: AppColors.confirmed,
                        label: 'Active disruptions',
                        value: activeAsync.valueOrNull?.length,
                        onTap: () => context.go('/map'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _PulseTile(
                        icon: Icons.check_circle_outline_rounded,
                        color: AppColors.resolved,
                        label: 'Resolved',
                        value: resolvedAsync.valueOrNull?.length,
                        onTap: () => context.go('/map'),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // --- My reports ---
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 10),
                child: Text('My reports', style: Theme.of(context).textTheme.titleMedium),
              ),
            ),

            if (mineAsync.isLoading && mineAsync.valueOrNull == null && queued.isEmpty)
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 120),
                sliver: SliverToBoxAdapter(child: SkeletonList(count: 3)),
              )
            else if (mineAsync.hasError && cards.isEmpty)
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 120),
                sliver: SliverToBoxAdapter(
                  child: Center(
                    child: Column(
                      children: [
                        Text(
                          (mineAsync.error is ApiException && (mineAsync.error as ApiException).code == 'HISTORY_UNAVAILABLE')
                              ? "Your report history will appear here once the server is updated. New reports are still being sent."
                              : mineAsync.error.toString(),
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5),
                        ),
                        TextButton(onPressed: () => ref.invalidate(myReportsProvider), child: const Text('Retry')),
                      ],
                    ),
                  ),
                ),
              )
            else if (cards.isEmpty)
              const SliverPadding(
                padding: EdgeInsets.fromLTRB(20, 8, 20, 120),
                sliver: SliverToBoxAdapter(child: _EmptyReports()),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 120),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, i) => Padding(
                      padding: EdgeInsets.only(bottom: i == cards.length - 1 ? 0 : 12),
                      child: cards[i]
                          .animate()
                          .fadeIn(delay: (60 * (i < 8 ? i : 8)).ms, duration: 320.ms)
                          .slideX(begin: 0.05, end: 0),
                    ),
                    childCount: cards.length,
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
  Widget build(BuildContext context) =>
      Container(width: 1, height: 34, color: Colors.white.withValues(alpha: 0.12));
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
            : AnimatedCounter(value: value, style: TextStyle(color: color, fontSize: 22, fontWeight: FontWeight.w800)),
        const SizedBox(height: 3),
        Text(label, style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 10.5)),
      ],
    );
  }
}

class _ReportCta extends StatelessWidget {
  final VoidCallback onTap;
  const _ReportCta({required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        gradient: AppColors.brandGradient,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.3), blurRadius: 20, offset: const Offset(0, 8))],
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), shape: BoxShape.circle),
                  child: const Icon(Icons.add_a_photo_rounded, color: Colors.white, size: 22),
                ),
                const SizedBox(width: 14),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Report a disruption',
                          style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800)),
                      SizedBox(height: 2),
                      Text('Landslide, flood, damaged road… takes 20 seconds',
                          style: TextStyle(color: Colors.white70, fontSize: 12)),
                    ],
                  ),
                ),
                const Icon(Icons.arrow_forward_rounded, color: Colors.white),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PulseTile extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final int? value;
  final VoidCallback onTap;
  const _PulseTile({required this.icon, required this.color, required this.label, required this.value, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(AppRadius.md),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppRadius.md),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 14, offset: const Offset(0, 5))],
        ),
        child: Row(
          children: [
            Icon(icon, color: color, size: 22),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(value?.toString() ?? '–',
                      style: TextStyle(color: color, fontSize: 18, fontWeight: FontWeight.w800)),
                  Text(label,
                      style: const TextStyle(color: AppColors.neutral600, fontSize: 11),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyReports extends StatelessWidget {
  const _EmptyReports();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: const Column(
        children: [
          Icon(Icons.fact_check_outlined, size: 40, color: AppColors.neutral400),
          SizedBox(height: 12),
          Text('No reports yet', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          SizedBox(height: 4),
          Text(
            "Reports you submit will appear here with their live status — from sent, to under review, to the command center's decision.",
            textAlign: TextAlign.center,
            style: TextStyle(color: AppColors.neutral600, fontSize: 12.5),
          ),
        ],
      ),
    );
  }
}

class _MyReportCard extends StatelessWidget {
  final FieldReport report;
  const _MyReportCard({required this.report});

  Color get _statusColor => switch (report.status) {
        FieldReportStatus.pending => AppColors.predicted,
        FieldReportStatus.confirmed => AppColors.resolved,
        FieldReportStatus.rejected => AppColors.confirmed,
      };

  String get _statusLabel => switch (report.status) {
        FieldReportStatus.pending => 'In review',
        FieldReportStatus.confirmed => 'Confirmed',
        FieldReportStatus.rejected => 'Rejected',
      };

  /// For "Other" reports the reporter's own short name ("Fallen tree") is
  /// the first line of the note, stored as "Other: Fallen tree".
  String get _title {
    if (report.type == 'other') {
      final first = (report.note ?? '').split('\n').first;
      if (first.startsWith('Other: ') && first.length > 7) return first.substring(7);
    }
    return fieldReportTypeLabel(report.type);
  }

  @override
  Widget build(BuildContext context) {
    final rejectedWithReason =
        report.status == FieldReportStatus.rejected && (report.reviewNote?.trim().isNotEmpty ?? false);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 16, offset: const Offset(0, 6))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.sm),
                child: SafeAssetImage(fieldReportTypeImage(report.type), width: 54, height: 54),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '$_title · ${_cap(report.severity)}',
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                    ),
                    const SizedBox(height: 4),
                    Text(_ago(report.capturedAt), style: const TextStyle(color: AppColors.neutral600, fontSize: 11.5)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: _statusColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(_statusLabel,
                    style: TextStyle(color: _statusColor, fontSize: 11.5, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          const SizedBox(height: 14),
          _ProgressTrack(status: report.status),
          if (rejectedWithReason) ...[
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.confirmed.withValues(alpha: 0.07),
                borderRadius: BorderRadius.circular(AppRadius.sm),
              ),
              child: Text('Reason: ${report.reviewNote!.trim()}',
                  style: const TextStyle(color: AppColors.confirmed, fontSize: 12)),
            ),
          ],
          if (report.status == FieldReportStatus.confirmed) ...[
            const SizedBox(height: 10),
            const Text('Verified by the command center — it is now on the live map.',
                style: TextStyle(color: AppColors.neutral600, fontSize: 11.5)),
          ],
        ],
      ),
    );
  }
}

/// Sent → Under review → Decision.
class _ProgressTrack extends StatelessWidget {
  final FieldReportStatus status;
  const _ProgressTrack({required this.status});

  @override
  Widget build(BuildContext context) {
    final decided = status != FieldReportStatus.pending;
    final endColor = switch (status) {
      FieldReportStatus.confirmed => AppColors.resolved,
      FieldReportStatus.rejected => AppColors.confirmed,
      FieldReportStatus.pending => AppColors.neutral200,
    };
    final endLabel = switch (status) {
      FieldReportStatus.confirmed => 'Confirmed',
      FieldReportStatus.rejected => 'Rejected',
      FieldReportStatus.pending => 'Decision',
    };
    final reviewColor = decided ? AppColors.teal600 : AppColors.predicted;

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _step('Sent', AppColors.teal600, true),
        _line(AppColors.teal600),
        _step('Under review', reviewColor, true),
        _line(decided ? endColor : AppColors.neutral200),
        _step(endLabel, endColor, decided),
      ],
    );
  }

  Widget _step(String label, Color color, bool filled) => Column(
        children: [
          Container(
            width: 12,
            height: 12,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: filled ? color : Colors.transparent,
              border: Border.all(color: color, width: 2),
            ),
          ),
          const SizedBox(height: 4),
          Text(label,
              style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: filled ? FontWeight.w700 : FontWeight.w500,
                  color: filled ? AppColors.neutral900 : AppColors.neutral400)),
        ],
      );

  Widget _line(Color c) => Expanded(
        child: Padding(
          padding: const EdgeInsets.only(top: 5, left: 4, right: 4),
          child: Container(height: 2, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(2))),
        ),
      );
}

class _QueuedCard extends StatelessWidget {
  final QueuedFieldReport report;
  const _QueuedCard({required this.report});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.predicted.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: AppColors.predicted.withValues(alpha: 0.25)),
      ),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadius.sm),
            child: SafeAssetImage(fieldReportTypeImage(report.type), width: 54, height: 54),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${fieldReportTypeLabel(report.type)} · ${_cap(report.severity)}',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                const SizedBox(height: 4),
                const Text('Saved on this phone — sends automatically when connected',
                    style: TextStyle(color: AppColors.neutral600, fontSize: 11.5)),
              ],
            ),
          ),
          const Icon(Icons.cloud_off_rounded, color: AppColors.predicted, size: 20),
        ],
      ),
    );
  }
}
