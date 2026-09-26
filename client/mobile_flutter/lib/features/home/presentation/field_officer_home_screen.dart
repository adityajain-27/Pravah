import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/disruption.dart';
import '../../../shared/widgets/skeleton.dart';
import '../../../shared/widgets/status_pill.dart';
import '../../auth/state/auth_controller.dart';
import '../../map/state/map_providers.dart';
import '../../reports/state/report_providers.dart';

/// Field Officer dashboard — every disruption below is a live row from
/// GET /disruptions (public map feed), and "your recent reports" is this
/// device's own submission history re-checked against GET /field-reports/:id
/// for current status (see report_providers.dart's myReportsProvider).
class FieldOfficerHomeScreen extends ConsumerWidget {
  const FieldOfficerHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = (ref.watch(authControllerProvider) as AuthAuthenticated?)?.user;
    final disruptionsAsync = ref.watch(disruptionsProvider);
    final myReportsAsync = ref.watch(myReportsProvider);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(disruptionsProvider);
        ref.invalidate(myReportsProvider);
      },
      child: CustomScrollView(
        slivers: [
          SliverAppBar(
            floating: true,
            backgroundColor: AppColors.terrain,
            title: Text('Hi, ${user?.name.split(' ').first ?? 'Field Officer'}', style: Theme.of(context).textTheme.titleLarge),
          ),
          SliverPadding(
            padding: const EdgeInsets.all(AppSpace.lg),
            sliver: SliverList(
              delegate: SliverChildListDelegate([
                _QuickReportCard(onTap: () => context.go('/report')),
                const SizedBox(height: AppSpace.lg),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Active disruptions nearby', style: Theme.of(context).textTheme.titleMedium),
                    TextButton(onPressed: () => context.go('/map'), child: const Text('View map')),
                  ],
                ),
                const SizedBox(height: AppSpace.sm),
                disruptionsAsync.when(
                  data: (list) {
                    if (list.isEmpty) {
                      return Text('No active disruptions reported right now.', style: TextStyle(color: AppColors.neutral400));
                    }
                    return Column(children: list.take(4).map((d) => _DisruptionRow(disruption: d)).toList());
                  },
                  loading: () => const SkeletonList(count: 3),
                  error: (_, __) => Text('Couldn\'t load the map feed.', style: TextStyle(color: AppColors.neutral400)),
                ),
                const SizedBox(height: AppSpace.lg),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Your recent reports', style: Theme.of(context).textTheme.titleMedium),
                    TextButton(onPressed: () => context.push('/my-reports'), child: const Text('See all')),
                  ],
                ),
                const SizedBox(height: AppSpace.sm),
                myReportsAsync.when(
                  data: (list) {
                    if (list.isEmpty) {
                      return Text('You haven\'t submitted a report yet.', style: TextStyle(color: AppColors.neutral400));
                    }
                    return Column(
                      children: list.take(3).map((r) => Card(
                        child: ListTile(
                          leading: Icon(
                            r.isQueued ? Icons.cloud_off_rounded : Icons.description_outlined,
                            color: r.isQueued ? AppColors.predicted : AppColors.teal600,
                          ),
                          title: Text(r.typeLabel),
                          subtitle: Text('${r.severityLabel} · ${DateFormat('d MMM, h:mm a').format(r.createdAt.toLocal())}'),
                          trailing: Text(r.statusLabel, style: TextStyle(fontSize: 12, color: AppColors.neutral600)),
                        ),
                      )).toList(),
                    );
                  },
                  loading: () => const SkeletonList(count: 2),
                  error: (_, __) => const SizedBox.shrink(),
                ),
                const SizedBox(height: AppSpace.xl),
              ]),
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickReportCard extends StatelessWidget {
  final VoidCallback onTap;
  const _QuickReportCard({required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(AppSpace.lg),
        decoration: BoxDecoration(
          color: AppColors.teal600,
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
        child: Row(
          children: [
            Container(
              width: 52, height: 52,
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(AppRadius.sm)),
              child: const Icon(Icons.add_location_alt_rounded, color: Colors.white),
            ),
            const SizedBox(width: AppSpace.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Report a hazard', style: Theme.of(context).textTheme.titleMedium?.copyWith(color: Colors.white)),
                  const Text('Landslide, flood, road or bridge damage', style: TextStyle(color: Colors.white70, fontSize: 12.5)),
                ],
              ),
            ),
            const Icon(Icons.arrow_forward_rounded, color: Colors.white),
          ],
        ),
      ),
    );
  }
}

class _DisruptionRow extends StatelessWidget {
  final Disruption disruption;
  const _DisruptionRow({required this.disruption});

  DisruptionStatus get _pill {
    switch (disruption.severity) {
      case DisruptionSeverity.critical:
      case DisruptionSeverity.high:
        return DisruptionStatus.confirmed;
      case DisruptionSeverity.medium:
        return DisruptionStatus.predicted;
      case DisruptionSeverity.low:
        return DisruptionStatus.monitoring;
      case DisruptionSeverity.unknown:
        return DisruptionStatus.unverified;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: AppSpace.sm),
      child: ListTile(
        leading: const Icon(Icons.warning_amber_rounded, color: AppColors.predicted),
        title: Text(disruption.type.label),
        subtitle: disruption.confidence != null
            ? Text('Confidence ${(disruption.confidence! * 100).round()}%')
            : null,
        trailing: StatusPill(status: _pill),
      ),
    );
  }
}
