import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/skeleton.dart';
import '../state/trip_providers.dart';

class TripListScreen extends ConsumerWidget {
  const TripListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tripsAsync = ref.watch(myTripsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My trips')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(myTripsProvider),
        child: tripsAsync.when(
          data: (trips) {
            if (trips.isEmpty) {
              return ListView(
                padding: const EdgeInsets.all(AppSpace.lg),
                children: const [SizedBox(height: 80), Center(child: Text('No trips assigned yet.'))],
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpace.lg),
              itemCount: trips.length,
              separatorBuilder: (_, __) => const SizedBox(height: AppSpace.sm),
              itemBuilder: (context, i) {
                final trip = trips[i];
                return Card(
                  child: ListTile(
                    onTap: () => context.push('/trips/${trip.id}'),
                    leading: const Icon(Icons.local_shipping_outlined, color: AppColors.teal600),
                    title: Text(trip.routeLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(trip.status.label),
                    trailing: const Icon(Icons.chevron_right_rounded),
                  ),
                );
              },
            );
          },
          loading: () => const Padding(padding: EdgeInsets.all(AppSpace.lg), child: SkeletonList(count: 5)),
          error: (e, _) => Center(child: Text('Couldn\'t load trips: $e')),
        ),
      ),
    );
  }
}
