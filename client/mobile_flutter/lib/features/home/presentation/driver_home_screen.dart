import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/models/trip.dart';
import '../../../shared/models/user.dart';
import '../../../shared/widgets/glass_card.dart';
import '../../../shared/widgets/pravaah_refresh_indicator.dart';
import '../../../shared/widgets/skeleton.dart';
import '../../../shared/widgets/video_background.dart';
import '../../trips/state/gps_tracking_controller.dart';
import '../../trips/state/trip_providers.dart';
import '../../vehicles/state/vehicle_providers.dart';
import '../../../shared/models/vehicle.dart';

class DriverHomeScreen extends ConsumerStatefulWidget {
  final AppUser user;
  const DriverHomeScreen({super.key, required this.user});

  @override
  ConsumerState<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends ConsumerState<DriverHomeScreen> {
  @override
  Widget build(BuildContext context) {
    // Binds the GPS tracking loop's lifecycle to the driver's active
    // trip — start()s when a trip goes in_transit, stop()s otherwise.
    // See GpsTrackingController for why this lives here rather than in a
    // standalone autoDispose provider.
    ref.listen(activeTripProvider, (previous, next) {
      ref.read(gpsTrackingControllerProvider).sync(next);
    });

    final tripsAsync = ref.watch(myTripsProvider);
    final activeTrip = ref.watch(activeTripProvider);
    final upcoming = ref.watch(upcomingTripsProvider);
    final vehicleAsync = ref.watch(myVehicleProvider);
    final isTracking = ref.watch(gpsTrackingControllerProvider).isTracking;
    final queuedPings = ref.watch(queuedGpsPingCountProvider).valueOrNull ?? 0;

    return Scaffold(
      backgroundColor: AppColors.terrain,
      body: PravaahRefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myTripsProvider);
          ref.invalidate(myVehicleProvider);
          await ref.read(myTripsProvider.future);
        },
        child: CustomScrollView(
          slivers: [
            // --- Hero gradient header -------------------------------------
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
                        asset: 'assets/videos/hero.mp4',
                        poster: 'assets/images/hero_truck.jpg',
                        opacity: 0.4,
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
                                  'Good to see you back',
                                  style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12.5),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  widget.user.name,
                                  style: const TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                            Container(
                              width: 46,
                              height: 46,
                              decoration: BoxDecoration(
                                gradient: AppColors.brandGradient,
                                shape: BoxShape.circle,
                                boxShadow: [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.4), blurRadius: 16)],
                              ),
                              child: const Icon(Icons.local_shipping_rounded, color: Colors.white, size: 22),
                            ),
                          ],
                        ).animate().fadeIn(duration: 450.ms).slideY(begin: -0.1, end: 0),
                        const SizedBox(height: 18),
                        Row(
                          children: [
                            vehicleAsync.when(
                              data: (v) => _HeroChip(
                                icon: Icons.local_shipping_outlined,
                                label: v != null ? '${v.regNo} · ${vehicleTypeLabel(v.type)}' : 'No vehicle assigned',
                              ),
                              loading: () => const SizedBox.shrink(),
                              error: (_, __) => const SizedBox.shrink(),
                            ),
                            if (isTracking) ...[
                              const SizedBox(width: 8),
                              const _LiveTrackingChip(),
                            ],
                          ],
                        ).animate().fadeIn(delay: 120.ms, duration: 400.ms),
                        if (queuedPings > 0) ...[
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Icon(Icons.cloud_off_rounded, size: 13, color: Colors.white.withValues(alpha: 0.5)),
                              const SizedBox(width: 5),
                              Text(
                                '$queuedPings location ping${queuedPings == 1 ? '' : 's'} queued locally — will sync automatically',
                                style: TextStyle(color: Colors.white.withValues(alpha: 0.5), fontSize: 10.5),
                              ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 22),
                        tripsAsync.when(
                          loading: () => const _GlassSkeleton(),
                          error: (err, _) => _ErrorGlassCard(
                            message: err.toString(),
                            onRetry: () => ref.invalidate(myTripsProvider),
                          ),
                          data: (_) => activeTrip == null
                              ? const _NoActiveTripGlassCard()
                              : _ActiveTripGlassCard(trip: activeTrip),
                        ).animate().fadeIn(delay: 160.ms, duration: 450.ms).slideY(begin: 0.06, end: 0),
                      ],
                    ),
                  ),
                ),
                  ],
                ),
              ),
            ),

            // --- Today's tasks ---------------------------------------------
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 22, 20, 8),
                child: Text("Today's tasks", style: Theme.of(context).textTheme.titleMedium),
              ),
            ),
            tripsAsync.when(
              loading: () => SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 110),
                sliver: SliverToBoxAdapter(child: SkeletonList(count: 3)),
              ),
              error: (_, __) => const SliverToBoxAdapter(child: SizedBox.shrink()),
              data: (_) => upcoming.isEmpty
                  ? SliverPadding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 110),
                      sliver: SliverToBoxAdapter(
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 24),
                            child: Text('No other trips queued.', style: TextStyle(color: AppColors.neutral400)),
                          ),
                        ),
                      ),
                    )
                  : SliverPadding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 110),
                      sliver: SliverList(
                        delegate: SliverChildBuilderDelegate(
                          (context, i) => Padding(
                            padding: EdgeInsets.only(bottom: i == upcoming.length - 1 ? 0 : 10),
                            child: _TaskCard(trip: upcoming[i])
                                .animate()
                                .fadeIn(delay: (70 * i).ms, duration: 350.ms)
                                .slideX(begin: 0.05, end: 0),
                          ),
                          childCount: upcoming.length,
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

class _HeroChip extends StatelessWidget {
  final IconData icon;
  final String label;
  const _HeroChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: Colors.white70),
          const SizedBox(width: 5),
          Text(label, style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

class _LiveTrackingChip extends StatefulWidget {
  const _LiveTrackingChip();

  @override
  State<_LiveTrackingChip> createState() => _LiveTrackingChipState();
}

class _LiveTrackingChipState extends State<_LiveTrackingChip> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.resolved.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.resolved.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          FadeTransition(
            opacity: _c,
            child: Container(width: 6, height: 6, decoration: const BoxDecoration(color: AppColors.resolved, shape: BoxShape.circle)),
          ),
          const SizedBox(width: 6),
          const Text('Live tracking', style: TextStyle(color: AppColors.resolved, fontSize: 11, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}

class _GlassSkeleton extends StatelessWidget {
  const _GlassSkeleton();

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      child: SizedBox(
        height: 120,
        child: Center(
          child: SizedBox(
            height: 22,
            width: 22,
            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white.withValues(alpha: 0.6)),
          ),
        ),
      ),
    );
  }
}

class _NoActiveTripGlassCard extends StatelessWidget {
  const _NoActiveTripGlassCard();

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      padding: const EdgeInsets.all(28),
      child: Column(
        children: [
          Icon(Icons.inbox_rounded, color: Colors.white.withValues(alpha: 0.5), size: 26),
          const SizedBox(height: 10),
          const Text('No active trip', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: Colors.white)),
          const SizedBox(height: 4),
          Text(
            "You'll see it here as soon as dispatch assigns one.",
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white.withValues(alpha: 0.55), fontSize: 12.5),
          ),
        ],
      ),
    );
  }
}

class _ErrorGlassCard extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  const _ErrorGlassCard({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      child: Column(
        children: [
          Icon(Icons.cloud_off_rounded, color: Colors.white.withValues(alpha: 0.5), size: 24),
          const SizedBox(height: 8),
          Text(message, textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12.5)),
          const SizedBox(height: 8),
          TextButton(
            onPressed: onRetry,
            style: TextButton.styleFrom(foregroundColor: AppColors.teal300),
            child: const Text('Retry'),
          ),
        ],
      ),
    );
  }
}

/// Real active-trip card — status/ETA all from the server, and the swipe
/// action calls PATCH /trips/:id/status via tripStatusControllerProvider.
class _ActiveTripGlassCard extends ConsumerWidget {
  final Trip trip;
  const _ActiveTripGlassCard({required this.trip});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final actionState = ref.watch(tripStatusControllerProvider);
    final busy = actionState is AsyncLoading;

    return GlassCard(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _TripStatusChip(status: trip.status),
              const Spacer(),
              if (trip.eta != null)
                Text(_etaText(trip.eta!), style: TextStyle(color: Colors.white.withValues(alpha: 0.65), fontSize: 12)),
            ],
          ),
          const SizedBox(height: 12),
          Text(trip.label, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800)),
          if (trip.vehicle != null) ...[
            const SizedBox(height: 4),
            Text('Vehicle ${trip.vehicle!.regNo}', style: TextStyle(color: Colors.white.withValues(alpha: 0.5), fontSize: 12)),
          ],
          const SizedBox(height: 18),
          if ((trip.status == TripStatus.inTransit || trip.status == TripStatus.delayed) &&
              trip.origin != null &&
              trip.destination != null) ...[
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () {
                  AppHaptics.press();
                  context.push('/trip/${trip.id}/navigate');
                },
                icon: const Icon(Icons.navigation_rounded, size: 17),
                label: const Text('Navigate'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: BorderSide(color: Colors.white.withValues(alpha: 0.35)),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                ),
              ),
            ),
            const SizedBox(height: 12),
          ],
          if (trip.status == TripStatus.assigned || trip.status == TripStatus.inTransit || trip.status == TripStatus.delayed)
            _SwipeToAdvance(
              label: trip.status == TripStatus.assigned ? 'Swipe to start trip' : 'Swipe to confirm arrival',
              busy: busy,
              onConfirmed: () {
                AppHaptics.confirm();
                ref.read(tripStatusControllerProvider.notifier).advance(trip);
              },
            ),
          if (trip.status == TripStatus.inTransit) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: busy ? null : () => ref.read(tripStatusControllerProvider.notifier).markDelayed(trip),
                style: TextButton.styleFrom(foregroundColor: AppColors.predicted),
                child: const Text('Report delay', style: TextStyle(fontSize: 12.5)),
              ),
            ),
          ],
        ],
      ),
    );
  }

  String _etaText(DateTime eta) {
    final diff = eta.difference(DateTime.now());
    if (diff.isNegative) return 'ETA passed';
    if (diff.inHours >= 1) return 'ETA ${diff.inHours}h ${diff.inMinutes % 60}m';
    return 'ETA ${diff.inMinutes} min';
  }
}

class _TripStatusChip extends StatelessWidget {
  final TripStatus status;
  const _TripStatusChip({required this.status});

  Color get _color {
    switch (status) {
      case TripStatus.assigned:
        return AppColors.monitoring;
      case TripStatus.inTransit:
        return AppColors.teal400;
      case TripStatus.delayed:
        return AppColors.predicted;
      case TripStatus.delivered:
        return AppColors.resolved;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: _color.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(999)),
      child: Text(status.label, style: TextStyle(color: _color, fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}

class _SwipeToAdvance extends StatefulWidget {
  final String label;
  final bool busy;
  final VoidCallback onConfirmed;
  const _SwipeToAdvance({required this.label, required this.busy, required this.onConfirmed});

  @override
  State<_SwipeToAdvance> createState() => _SwipeToAdvanceState();
}

class _SwipeToAdvanceState extends State<_SwipeToAdvance> {
  double _drag = 0;
  static const _handleSize = 46.0;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final maxDrag = constraints.maxWidth - _handleSize;
        return Container(
          height: _handleSize,
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(999)),
          child: Stack(
            children: [
              Center(
                child: Text(
                  widget.busy ? 'Updating…' : widget.label,
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.7), fontSize: 12.5, fontWeight: FontWeight.w600),
                ),
              ),
              AnimatedPositioned(
                duration: Duration.zero,
                left: _drag,
                child: GestureDetector(
                  onHorizontalDragUpdate: widget.busy
                      ? null
                      : (details) => setState(() => _drag = (_drag + details.delta.dx).clamp(0.0, maxDrag)),
                  onHorizontalDragEnd: widget.busy
                      ? null
                      : (_) {
                          if (_drag > maxDrag * 0.82) widget.onConfirmed();
                          setState(() => _drag = 0);
                        },
                  child: Container(
                    width: _handleSize,
                    height: _handleSize,
                    decoration: BoxDecoration(
                      gradient: widget.busy ? null : AppColors.brandGradient,
                      color: widget.busy ? Colors.white24 : null,
                      shape: BoxShape.circle,
                      boxShadow: widget.busy
                          ? null
                          : [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.5), blurRadius: 14)],
                    ),
                    child: widget.busy
                        ? const Padding(
                            padding: EdgeInsets.all(13),
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.chevron_right_rounded, color: Colors.white),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _TaskCard extends StatelessWidget {
  final Trip trip;
  const _TaskCard({required this.trip});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 16, offset: const Offset(0, 6))],
      ),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(gradient: AppColors.brandGradient, borderRadius: BorderRadius.circular(13)),
            child: const Icon(Icons.local_shipping_outlined, color: Colors.white, size: 19),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(trip.label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                const SizedBox(height: 2),
                Text(trip.status.label, style: const TextStyle(color: AppColors.neutral600, fontSize: 12)),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.neutral400),
        ],
      ),
    );
  }
}