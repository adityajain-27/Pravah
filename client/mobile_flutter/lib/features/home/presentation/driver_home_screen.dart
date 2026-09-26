import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/trip.dart';
import '../../../shared/models/vehicle.dart';
import '../../../shared/widgets/skeleton.dart';
import '../../../shared/widgets/status_pill.dart';
import '../../auth/state/auth_controller.dart';
import '../../gps/service/location_tracking_service.dart';
import '../../trips/state/trip_providers.dart';

/// Truck / Convoy Driver dashboard. Every number on this screen comes from
/// GET /trips and GET /vehicles/me — nothing here is placeholder copy.
class DriverHomeScreen extends ConsumerStatefulWidget {
  const DriverHomeScreen({super.key});

  @override
  ConsumerState<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends ConsumerState<DriverHomeScreen> {
  @override
  Widget build(BuildContext context) {
    final tripsAsync = ref.watch(myTripsProvider);
    final activeTrip = ref.watch(activeTripProvider);
    final vehicleAsync = ref.watch(myVehicleProvider);
    final user = (ref.watch(authControllerProvider) as AuthAuthenticated?)?.user;

    // Keep the live-tracking service running exactly while there's an
    // in-transit trip — starts/stops itself as that changes, no manual toggle.
    ref.listen(activeTripProvider, (previous, next) {
      final tracker = ref.read(locationTrackingServiceProvider);
      final vehicle = vehicleAsync.valueOrNull;
      if (next != null && next.status == TripStatus.inTransit && vehicle != null) {
        tracker.start(vehicleId: vehicle.id, tripId: next.id);
      } else if (next == null || next.status != TripStatus.inTransit) {
        tracker.stop();
      }
    });

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(myTripsProvider);
        ref.invalidate(myVehicleProvider);
      },
      child: CustomScrollView(
        slivers: [
          SliverAppBar(
            floating: true,
            backgroundColor: AppColors.terrain,
            title: Text('Hi, ${user?.name.split(' ').first ?? 'Driver'}', style: Theme.of(context).textTheme.titleLarge),
          ),
          SliverPadding(
            padding: const EdgeInsets.all(AppSpace.lg),
            sliver: SliverList(
              delegate: SliverChildListDelegate([
                vehicleAsync.when(
                  data: (vehicle) => _VehicleCard(vehicle: vehicle),
                  loading: () => const SkeletonCard(height: 76),
                  error: (_, __) => const SizedBox.shrink(),
                ),
                const SizedBox(height: AppSpace.lg),
                Text('Current trip', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: AppSpace.sm),
                tripsAsync.when(
                  data: (_) => activeTrip == null
                      ? const _NoActiveTripCard()
                      : _ActiveTripCard(trip: activeTrip),
                  loading: () => const SkeletonCard(height: 180),
                  error: (e, _) => _ErrorCard(message: e.toString(), onRetry: () => ref.invalidate(myTripsProvider)),
                ),
                const SizedBox(height: AppSpace.lg),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('All assigned trips', style: Theme.of(context).textTheme.titleMedium),
                    TextButton(onPressed: () => context.push('/trips'), child: const Text('See all')),
                  ],
                ),
                const SizedBox(height: AppSpace.sm),
                tripsAsync.when(
                  data: (trips) {
                    final upcoming = trips.where((t) => t.id != activeTrip?.id).take(3).toList();
                    if (upcoming.isEmpty) {
                      return Text('No other trips right now.', style: TextStyle(color: AppColors.neutral400));
                    }
                    return Column(
                      children: upcoming
                          .map((t) => Padding(
                                padding: const EdgeInsets.only(bottom: AppSpace.sm),
                                child: _TripRow(trip: t),
                              ))
                          .toList(),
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

class _VehicleCard extends StatelessWidget {
  final Vehicle? vehicle;
  const _VehicleCard({required this.vehicle});

  @override
  Widget build(BuildContext context) {
    if (vehicle == null) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.md),
          child: Row(
            children: [
              const Icon(Icons.local_shipping_outlined, color: AppColors.neutral400),
              const SizedBox(width: AppSpace.sm),
              Text('No vehicle currently assigned to you', style: TextStyle(color: AppColors.neutral600)),
            ],
          ),
        ),
      );
    }
    final v = vehicle!;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpace.md),
        child: Row(
          children: [
            Container(
              width: 48, height: 48,
              decoration: BoxDecoration(color: AppColors.teal50, borderRadius: BorderRadius.circular(AppRadius.sm)),
              child: const Icon(Icons.local_shipping_rounded, color: AppColors.teal600),
            ),
            const SizedBox(width: AppSpace.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(v.regNo, style: Theme.of(context).textTheme.titleMedium),
                  Text(
                    '${v.type.label}${v.gvwTonnes != null ? ' · ${v.gvwTonnes!.toStringAsFixed(1)}t GVW' : ''}',
                    style: TextStyle(color: AppColors.neutral600, fontSize: 12.5),
                  ),
                ],
              ),
            ),
            _VehicleStatusChip(status: v.status),
          ],
        ),
      ),
    );
  }
}

class _VehicleStatusChip extends StatelessWidget {
  final VehicleStatus status;
  const _VehicleStatusChip({required this.status});

  @override
  Widget build(BuildContext context) {
    final color = status == VehicleStatus.onTrip
        ? AppColors.monitoring
        : status == VehicleStatus.available
            ? AppColors.resolved
            : AppColors.unverified;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
      child: Text(status.label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}

class _NoActiveTripCard extends StatelessWidget {
  const _NoActiveTripCard();

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Column(
          children: [
            const Icon(Icons.local_shipping_outlined, size: 36, color: AppColors.neutral400),
            const SizedBox(height: AppSpace.sm),
            Text('No active trip', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(
              'You\'ll see it here the moment dispatch assigns one.',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.neutral600),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActiveTripCard extends ConsumerWidget {
  final Trip trip;
  const _ActiveTripCard({required this.trip});

  DisruptionStatus _pillFor(TripStatus s) {
    switch (s) {
      case TripStatus.assigned:
        return DisruptionStatus.unverified;
      case TripStatus.inTransit:
        return DisruptionStatus.monitoring;
      case TripStatus.delayed:
        return DisruptionStatus.predicted;
      case TripStatus.delivered:
        return DisruptionStatus.resolved;
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final etaFmt = trip.eta != null ? DateFormat('h:mm a, d MMM').format(trip.eta!.toLocal()) : '—';
    return GestureDetector(
      onTap: () => context.push('/trips/${trip.id}'),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(child: Text(trip.routeLabel, style: Theme.of(context).textTheme.titleMedium)),
                  StatusPill(status: _pillFor(trip.status), pulse: trip.status == TripStatus.inTransit),
                ],
              ),
              const SizedBox(height: AppSpace.sm),
              Row(
                children: [
                  const Icon(Icons.schedule_rounded, size: 16, color: AppColors.neutral400),
                  const SizedBox(width: 4),
                  Text('ETA $etaFmt', style: TextStyle(color: AppColors.neutral600, fontSize: 13)),
                  if (trip.distanceKm != null) ...[
                    const SizedBox(width: 12),
                    const Icon(Icons.route_outlined, size: 16, color: AppColors.neutral400),
                    const SizedBox(width: 4),
                    Text('${trip.distanceKm!.toStringAsFixed(0)} km', style: TextStyle(color: AppColors.neutral600, fontSize: 13)),
                  ],
                ],
              ),
              const SizedBox(height: AppSpace.md),
              if (trip.status.nextActions.isNotEmpty)
                Row(
                  children: trip.status.nextActions
                      .map((next) => Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: OutlinedButton(
                              onPressed: () async {
                                try {
                                  await ref.read(tripDetailProvider(trip.id).notifier).updateStatus(next);
                                  ref.invalidate(myTripsProvider);
                                } catch (_) {
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(content: Text('Could not update trip status. Try again.')),
                                    );
                                  }
                                }
                              },
                              child: Text('Mark ${next.label}'),
                            ),
                          ))
                      .toList(),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TripRow extends StatelessWidget {
  final Trip trip;
  const _TripRow({required this.trip});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => context.push('/trips/${trip.id}'),
      child: Card(
        child: ListTile(
          leading: const Icon(Icons.local_shipping_outlined, color: AppColors.teal600),
          title: Text(trip.routeLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
          subtitle: Text(trip.status.label),
          trailing: const Icon(Icons.chevron_right_rounded),
        ),
      ),
    );
  }
}

class _ErrorCard extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  const _ErrorCard({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpace.md),
        child: Column(
          children: [
            const Icon(Icons.wifi_off_rounded, color: AppColors.neutral400),
            const SizedBox(height: 8),
            Text('Couldn\'t load trips', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 4),
            TextButton(onPressed: onRetry, child: const Text('Retry')),
          ],
        ),
      ),
    );
  }
}
