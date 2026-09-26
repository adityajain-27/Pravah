import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_marker_cluster/flutter_map_marker_cluster.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/disruption.dart';
import '../state/map_providers.dart';

/// The live disruption map — same GET /disruptions feed as the public web
/// map. Every marker's popup shows the server's actual fused confidence
/// score and breakdown, not a fabricated one.
class LiveMapScreen extends ConsumerWidget {
  const LiveMapScreen({super.key});

  Color _severityColor(DisruptionSeverity s) {
    switch (s) {
      case DisruptionSeverity.critical:
        return AppColors.confirmed;
      case DisruptionSeverity.high:
        return AppColors.predicted;
      case DisruptionSeverity.medium:
        return AppColors.monitoring;
      case DisruptionSeverity.low:
        return AppColors.resolved;
      case DisruptionSeverity.unknown:
        return AppColors.unverified;
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final disruptionsAsync = ref.watch(disruptionsProvider);
    final filter = ref.watch(disruptionStatusFilterProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Live disruption map'),
        actions: [
          PopupMenuButton<DisruptionStatusFilter>(
            initialValue: filter,
            onSelected: (v) => ref.read(disruptionStatusFilterProvider.notifier).state = v,
            itemBuilder: (context) => const [
              PopupMenuItem(value: DisruptionStatusFilter.active, child: Text('Active')),
              PopupMenuItem(value: DisruptionStatusFilter.monitoring, child: Text('Monitoring')),
              PopupMenuItem(value: DisruptionStatusFilter.resolved, child: Text('Resolved')),
              PopupMenuItem(value: DisruptionStatusFilter.all, child: Text('All')),
            ],
            icon: const Icon(Icons.filter_list_rounded),
          ),
        ],
      ),
      body: disruptionsAsync.when(
        data: (disruptions) {
          final points = disruptions.where((d) => d.position != null).toList();
          return FlutterMap(
            options: MapOptions(
              initialCenter: points.isNotEmpty ? points.first.position! : const LatLng(26.14, 91.73),
              initialZoom: 8,
            ),
            children: [
              TileLayer(urlTemplate: Env.tileUrlTemplate, userAgentPackageName: Env.userAgentPackageName),
              MarkerClusterLayerWidget(
                options: MarkerClusterLayerOptions(
                  maxClusterRadius: 45,
                  markers: points
                      .map((d) => Marker(
                            point: d.position!,
                            width: 40, height: 40,
                            child: GestureDetector(
                              onTap: () => _showDetail(context, d),
                              child: Icon(Icons.location_on_rounded, color: _severityColor(d.severity), size: 38),
                            ),
                          ))
                      .toList(),
                  builder: (context, markers) => Container(
                    decoration: BoxDecoration(color: AppColors.teal600, shape: BoxShape.circle),
                    child: Center(child: Text('${markers.length}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
                  ),
                ),
              ),
            ],
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Couldn\'t load the map: $e')),
      ),
    );
  }

  void _showDetail(BuildContext context, Disruption d) {
    showModalBottomSheet(
      context: context,
      builder: (context) => Padding(
        padding: const EdgeInsets.all(AppSpace.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.warning_amber_rounded, color: _severityColor(d.severity)),
                const SizedBox(width: 8),
                Text(d.type.label, style: Theme.of(context).textTheme.titleLarge),
              ],
            ),
            const SizedBox(height: 8),
            Text('Severity: ${d.severity.label} · Status: ${d.status.label}'),
            if (d.confidence != null) ...[
              const SizedBox(height: 12),
              Text('Confidence: ${(d.confidence! * 100).round()}%', style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(value: d.confidence, minHeight: 8, backgroundColor: AppColors.neutral100),
              ),
            ],
            if (d.confidenceBreakdown != null) ...[
              const SizedBox(height: 12),
              ...d.confidenceBreakdown!.entries.map((e) => Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(e.key, style: TextStyle(color: AppColors.neutral600)),
                        Text('${((e.value as num) * 100).round()}%'),
                      ],
                    ),
                  )),
            ],
            if (d.startedAt != null) ...[
              const SizedBox(height: 12),
              Text('Started ${d.startedAt!.toLocal()}', style: TextStyle(color: AppColors.neutral400, fontSize: 12)),
            ],
          ],
        ),
      ),
    );
  }
}
