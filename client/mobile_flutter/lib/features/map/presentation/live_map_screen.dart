import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/config/env.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/disruption.dart';
import '../../../shared/widgets/status_pill.dart';
import '../../trips/state/trip_providers.dart';
import '../state/disruption_providers.dart';
import '../state/route_providers.dart';

const _nerCenter = LatLng(26.2, 92.9); // roughly central Assam — starting viewport only

/// Real GET /disruptions feed (public — no auth) rendered as map pins, PLUS
/// — the part that was entirely missing before — the driver's active trip
/// route as a polyline with origin/destination markers.
///
/// Colour/status for disruption pins comes from
/// DisruptionApiStatusX.pillStatus, a documented 3→5 mapping, never
/// invented per-pin data. The route line comes from
/// activeTripRouteProvider (server-stored planned_route_geom first, a live
/// OSRM call second, a straight line last resort — see route_providers.dart).
class LiveMapScreen extends ConsumerStatefulWidget {
  const LiveMapScreen({super.key});

  @override
  ConsumerState<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends ConsumerState<LiveMapScreen> {
  final _mapController = MapController();
  Disruption? _selected;
  bool _framedRoute = false;

  @override
  Widget build(BuildContext context) {
    final disruptionsAsync = ref.watch(disruptionsListProvider(const DisruptionsQuery()));
    final pins = (disruptionsAsync.valueOrNull ?? const [])
        .where((d) => d.lat != null && d.lon != null)
        .toList();

    final trip = ref.watch(activeTripProvider);
    final routeAsync = ref.watch(activeTripRouteProvider);
    final routePoints = routeAsync.valueOrNull ?? const [];

    // Frame the route the first time it arrives for this trip, instead of
    // leaving the driver staring at the fixed NER-wide starting viewport
    // (or having to pinch-zoom to find their own corridor).
    if (routePoints.length > 1 && !_framedRoute) {
      _framedRoute = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _mapController.fitCamera(
          CameraFit.coordinates(coordinates: routePoints, padding: const EdgeInsets.fromLTRB(40, 120, 40, 220)),
        );
      });
    }
    if (trip == null) _framedRoute = false;

    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: const MapOptions(
              initialCenter: _nerCenter,
              initialZoom: 6.4,
              minZoom: 5,
              maxZoom: 17,
            ),
            children: [
              TileLayer(
                urlTemplate: Env.tileUrlTemplate,
                userAgentPackageName: 'com.developeradi001.pravah',
              ),
              if (routePoints.length > 1)
                PolylineLayer(
                  polylines: [
                    Polyline(points: routePoints, strokeWidth: 5, color: AppColors.teal600),
                  ],
                ),
              if (trip?.origin != null)
                MarkerLayer(markers: [
                  Marker(
                    point: LatLng(trip!.origin!.lat, trip.origin!.lng),
                    width: 34,
                    height: 34,
                    child: const _EndpointPin(color: AppColors.resolved, icon: Icons.trip_origin_rounded),
                  ),
                ]),
              if (trip?.destination != null)
                MarkerLayer(markers: [
                  Marker(
                    point: LatLng(trip!.destination!.lat, trip.destination!.lng),
                    width: 34,
                    height: 34,
                    child: const _EndpointPin(color: AppColors.confirmed, icon: Icons.flag_rounded),
                  ),
                ]),
              MarkerLayer(
                markers: pins
                    .map(
                      (d) => Marker(
                        point: LatLng(d.lat!, d.lon!),
                        width: 44,
                        height: 44,
                        child: GestureDetector(
                          onTap: () => setState(() => _selected = d),
                          child: _PulsingMapPin(color: d.status.pillStatus.color),
                        ),
                      ),
                    )
                    .toList(),
              ),
            ],
          ),

          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: Container(
              height: 100,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Colors.black.withValues(alpha: 0.35), Colors.transparent],
                ),
              ),
            ),
          ),

          Positioned(
            top: 52,
            left: 20,
            right: 20,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Text('Live map', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700)),
                    const Spacer(),
                    if (disruptionsAsync.isLoading || routeAsync.isLoading)
                      const SizedBox(
                        height: 18,
                        width: 18,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    else
                      _RoundIconButton(
                        icon: Icons.refresh_rounded,
                        onTap: () {
                          ref.invalidate(disruptionsListProvider);
                          ref.invalidate(activeTripRouteProvider);
                        },
                      ),
                  ],
                ),
                if (trip != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    trip.label,
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.7), fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                ],
              ],
            ),
          ),

          if (disruptionsAsync.hasError)
            Positioned(
              top: 100,
              left: 20,
              right: 20,
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppRadius.md)),
                child: Text(
                  'Could not load disruptions: ${disruptionsAsync.error}',
                  style: const TextStyle(color: AppColors.confirmed, fontSize: 12),
                ),
              ),
            ),

          Positioned(
            right: 16,
            bottom: _selected != null ? 220 : 32,
            child: _RoundIconButton(
              icon: Icons.my_location_rounded,
              filled: true,
              onTap: () => _mapController.move(_nerCenter, 6.4),
            ),
          ),

          if (_selected != null)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: _DisruptionSheet(disruption: _selected!, onClose: () => setState(() => _selected = null)),
            ),
        ],
      ),
    );
  }
}

class _RoundIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool filled;

  const _RoundIconButton({required this.icon, required this.onTap, this.filled = false});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: filled ? AppColors.teal600 : Colors.white,
      shape: const CircleBorder(),
      elevation: 4,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Icon(icon, size: 20, color: filled ? Colors.white : AppColors.neutral900),
        ),
      ),
    );
  }
}

/// A simple origin/destination flag pin — deliberately still (no pulse),
/// so it reads as a fixed endpoint rather than a live disruption.
class _EndpointPin extends StatelessWidget {
  final Color color;
  final IconData icon;
  const _EndpointPin({required this.color, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: color,
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 2.5),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 6, offset: const Offset(0, 2))],
      ),
      child: Icon(icon, color: Colors.white, size: 16),
    );
  }
}

class _PulsingMapPin extends StatefulWidget {
  final Color color;
  const _PulsingMapPin({required this.color});

  @override
  State<_PulsingMapPin> createState() => _PulsingMapPinState();
}

class _PulsingMapPinState extends State<_PulsingMapPin> with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500))..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final scale = 1 + (_controller.value * 1.6);
        final opacity = (1 - _controller.value).clamp(0.0, 1.0);
        return Stack(
          alignment: Alignment.center,
          children: [
            Transform.scale(
              scale: scale,
              child: Opacity(
                opacity: opacity * 0.5,
                child: Container(width: 20, height: 20, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
              ),
            ),
            Container(
              width: 18,
              height: 18,
              decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2.5)),
            ),
          ],
        );
      },
    );
  }
}

class _DisruptionSheet extends StatelessWidget {
  final Disruption disruption;
  final VoidCallback onClose;

  const _DisruptionSheet({required this.disruption, required this.onClose});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(color: AppColors.neutral200, borderRadius: BorderRadius.circular(999)),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Text(
                  disruption.typeLabel,
                  style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(icon: const Icon(Icons.close_rounded, size: 20), onPressed: onClose),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              StatusPill(status: disruption.status.pillStatus, pulse: disruption.status == DisruptionApiStatus.active),
              const SizedBox(width: 8),
              Text(
                'Severity: ${disruption.severity[0].toUpperCase()}${disruption.severity.substring(1)}',
                style: const TextStyle(color: AppColors.neutral600, fontSize: 12),
              ),
            ],
          ),
          if (disruption.confidence != null) ...[
            const SizedBox(height: 8),
            Text(
              'Confidence: ${(disruption.confidence! * 100).toStringAsFixed(0)}%',
              style: const TextStyle(color: AppColors.neutral600, fontSize: 12),
            ),
          ],
          if (disruption.expectedClearAt != null) ...[
            const SizedBox(height: 8),
            Text(
              'Expected clear: ${disruption.expectedClearAt!.toLocal().toString().split('.').first}',
              style: const TextStyle(color: AppColors.neutral600, fontSize: 12),
            ),
          ],
        ],
      ),
    );
  }
}