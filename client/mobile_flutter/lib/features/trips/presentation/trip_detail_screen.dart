import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/trip.dart';
import '../state/trip_providers.dart';

class TripDetailScreen extends ConsumerWidget {
  final int tripId;
  const TripDetailScreen({super.key, required this.tripId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tripAsync = ref.watch(tripDetailProvider(tripId));

    return Scaffold(
      appBar: AppBar(title: Text('Trip #$tripId')),
      body: tripAsync.when(
        data: (trip) => _TripDetailBody(trip: trip),
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Couldn\'t load this trip: $e')),
      ),
    );
  }
}

class _TripDetailBody extends ConsumerWidget {
  final Trip trip;
  const _TripDetailBody({required this.trip});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mapController = MapController();
    final routePoints = trip.currentRoute.isNotEmpty ? trip.currentRoute : trip.plannedRoute;
    final liveMarker = trip.latestGpsPing?.position;
    final center = liveMarker ?? (routePoints.isNotEmpty ? routePoints.first : (trip.origin?.latLng ?? const LatLng(26.14, 91.73)));

    return Column(
      children: [
        SizedBox(
          height: 260,
          child: FlutterMap(
            mapController: mapController,
            options: MapOptions(initialCenter: center, initialZoom: 10),
            children: [
              TileLayer(urlTemplate: Env.tileUrlTemplate, userAgentPackageName: Env.userAgentPackageName),
              if (routePoints.isNotEmpty)
                PolylineLayer(polylines: [Polyline(points: routePoints, color: AppColors.teal600, strokeWidth: 4)]),
              MarkerLayer(markers: [
                if (trip.origin != null)
                  Marker(point: trip.origin!.latLng, width: 28, height: 28, child: const Icon(Icons.trip_origin, color: AppColors.neutral600)),
                if (trip.destination != null)
                  Marker(point: trip.destination!.latLng, width: 32, height: 32, child: const Icon(Icons.flag_rounded, color: AppColors.confirmed)),
                if (liveMarker != null)
                  Marker(
                    point: liveMarker,
                    width: 36, height: 36,
                    child: const Icon(Icons.local_shipping_rounded, color: AppColors.teal700, size: 30),
                  ),
              ]),
            ],
          ),
        ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(AppSpace.lg),
            children: [
              Text(trip.routeLabel, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 4),
              Text(trip.status.label, style: TextStyle(color: AppColors.teal700, fontWeight: FontWeight.w700)),
              const SizedBox(height: AppSpace.lg),
              _InfoRow(icon: Icons.schedule_rounded, label: 'ETA', value: trip.eta != null ? DateFormat('h:mm a, d MMM').format(trip.eta!.toLocal()) : '—'),
              _InfoRow(icon: Icons.route_outlined, label: 'Distance', value: trip.distanceKm != null ? '${trip.distanceKm!.toStringAsFixed(1)} km' : '—'),
              _InfoRow(
                icon: Icons.departure_board_outlined,
                label: 'Scheduled departure',
                value: trip.scheduledDepartureAt != null ? DateFormat('h:mm a, d MMM').format(trip.scheduledDepartureAt!.toLocal()) : 'Immediately',
              ),
              if (trip.latestGpsPing != null)
                _InfoRow(
                  icon: Icons.speed_rounded,
                  label: 'Last known speed',
                  value: trip.latestGpsPing!.speedKmh != null ? '${trip.latestGpsPing!.speedKmh!.toStringAsFixed(0)} km/h' : '—',
                ),
              const SizedBox(height: AppSpace.xl),
              if (trip.status.nextActions.isNotEmpty) ...[
                Text('Update status', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: AppSpace.sm),
                Wrap(
                  spacing: 10, runSpacing: 10,
                  children: trip.status.nextActions
                      .map((next) => FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: next == TripStatus.delayed ? AppColors.predicted : AppColors.teal600,
                            ),
                            onPressed: () async {
                              try {
                                await ref.read(tripDetailProvider(trip.id).notifier).updateStatus(next);
                                if (context.mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Marked ${next.label}')));
                                }
                              } catch (_) {
                                if (context.mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Could not update status. Check your connection and try again.')),
                                  );
                                }
                              }
                            },
                            child: Text('Mark ${next.label}'),
                          ))
                      .toList(),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  const _InfoRow({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          Icon(icon, size: 20, color: AppColors.neutral400),
          const SizedBox(width: 12),
          Expanded(child: Text(label, style: TextStyle(color: AppColors.neutral600))),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
