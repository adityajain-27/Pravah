import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/user.dart';
import '../../../shared/widgets/status_pill.dart';

class OfficerHomeScreen extends StatelessWidget {
  final AppUser user;
  const OfficerHomeScreen({super.key, required this.user});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${user.role.label} console', style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                    Text(user.name, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
                  ],
                ),
              ),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                child: Row(
                  children: [
                    Expanded(child: _StatChip(value: '7', label: 'To verify', color: AppColors.predicted)),
                    const SizedBox(width: 10),
                    Expanded(child: _StatChip(value: '3', label: 'Active', color: AppColors.confirmed)),
                    const SizedBox(width: 10),
                    Expanded(child: _StatChip(value: '18', label: 'Resolved wk', color: AppColors.resolved)),
                  ],
                ),
              ).animate().fadeIn(duration: 350.ms),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
                child: Text('Verification queue', style: Theme.of(context).textTheme.titleMedium),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
              sliver: SliverList(
                delegate: SliverChildBuilderDelegate(
                  (context, i) => Padding(
                    padding: EdgeInsets.only(bottom: i == 3 ? 0 : 10),
                    child: _QueueCard(index: i)
                        .animate()
                        .fadeIn(delay: (70 * i).ms, duration: 320.ms)
                        .slideX(begin: 0.05, end: 0),
                  ),
                  childCount: 4,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  final String value;
  final String label;
  final Color color;
  const _StatChip({required this.value, required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Column(
        children: [
          Text(value, style: TextStyle(color: color, fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(color: AppColors.neutral600, fontSize: 10.5), textAlign: TextAlign.center),
        ],
      ),
    );
  }
}

class _QueueCard extends StatelessWidget {
  final int index;
  const _QueueCard({required this.index});

  @override
  Widget build(BuildContext context) {
    const types = ['Landslide — NH-13', 'Bridge damage — Kameng river', 'Road damage — Bomdila bypass', 'Flood — Dibang valley'];
    const statuses = [DisruptionStatus.predicted, DisruptionStatus.confirmed, DisruptionStatus.unverified, DisruptionStatus.monitoring];
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 16, offset: const Offset(0, 6)),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(types[index], style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                const SizedBox(height: 6),
                StatusPill(status: statuses[index], pulse: statuses[index] == DisruptionStatus.confirmed),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.neutral400),
        ],
      ),
    );
  }
}
