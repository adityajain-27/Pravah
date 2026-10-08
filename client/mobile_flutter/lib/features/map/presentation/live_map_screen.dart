import '../../../shared/widgets/safe_asset_image.dart';
import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_marker_cluster/flutter_map_marker_cluster.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_images.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/models/disruption.dart';
import '../../../shared/widgets/status_pill.dart';
import '../data/weather_repository.dart';
import '../state/disruption_providers.dart';
import 'map_pins.dart';
import 'map_styles.dart';
import 'map_theme.dart';
import 'radar_layer.dart';
import 'rain_overlay.dart';

const _nerCenter = LatLng(26.2, 92.9); // roughly central Assam — starting viewport only
const _nerZoom = 6.4;

/// Real GET /disruptions feed (public — no auth) rendered as map pins,
/// clustered, filterable by status, with a real weather-driven
/// day/night/rain theme and a photo detail sheet per pin. Colour/status
/// comes from DisruptionApiStatusX.pillStatus, a documented 3→5 mapping,
/// never invented per-pin data.
class LiveMapScreen extends ConsumerStatefulWidget {
  const LiveMapScreen({super.key});

  @override
  ConsumerState<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends ConsumerState<LiveMapScreen> with SingleTickerProviderStateMixin {
  final _mapController = MapController();
  late final AnimationController _cam = AnimationController(vsync: this, duration: const Duration(milliseconds: 750));

  Disruption? _selected;
  MapMode _mode = MapMode.auto;
  DisruptionApiStatus? _filter; // null = all
  bool _radar = false;

  LatLng? _me;
  double? _meAccuracy;
  double _rotation = 0;

  WeatherNow? _weather;
  Timer? _weatherTimer;

  @override
  void initState() {
    super.initState();
    _locateMe(ask: false, animate: false);
    _loadWeather();
    _weatherTimer = Timer.periodic(const Duration(minutes: 10), (_) => _loadWeather());
  }

  @override
  void dispose() {
    _weatherTimer?.cancel();
    _cam.dispose();
    super.dispose();
  }

  Future<void> _loadWeather() async {
    try {
      final w = await WeatherRepository().fetch(_me ?? _nerCenter);
      if (mounted) setState(() => _weather = w);
    } catch (_) {
      // stays null — theme just falls back to clock-based day/night
    }
  }

  Future<void> _locateMe({bool ask = true, bool animate = true}) async {
    try {
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied && ask) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) return;
      final pos = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
      if (!mounted) return;
      final me = LatLng(pos.latitude, pos.longitude);
      setState(() {
        _me = me;
        _meAccuracy = pos.accuracy;
      });
      _loadWeather();
      if (animate) _flyTo(me, 13);
    } catch (_) {}
  }

  /// Smooth camera glide — flutter_map has no built-in animated move.
  void _flyTo(LatLng dest, double zoom) {
    final cam = _mapController.camera;
    final lat = Tween(begin: cam.center.latitude, end: dest.latitude);
    final lng = Tween(begin: cam.center.longitude, end: dest.longitude);
    final z = Tween(begin: cam.zoom, end: zoom);
    final curve = CurvedAnimation(parent: _cam, curve: Curves.easeInOutCubic);
    void tick() => _mapController.move(LatLng(lat.evaluate(curve), lng.evaluate(curve)), z.evaluate(curve));
    _cam.reset();
    _cam.addListener(tick);
    _cam.forward().whenComplete(() => _cam.removeListener(tick));
  }

  void _fitAll(List<Disruption> pins) {
    if (pins.isEmpty) return;
    AppHaptics.tap();
    _mapController.fitCamera(
      CameraFit.coordinates(
        coordinates: [for (final d in pins) LatLng(d.lat!, d.lon!)],
        padding: const EdgeInsets.fromLTRB(60, 190, 60, 200),
        maxZoom: 12,
      ),
    );
  }

  void _pickMode() => showMapModeSheet(
        context: context,
        current: _mode,
        weather: _weather,
        onMode: (m) => setState(() => _mode = m),
        radar: _radar,
        onRadar: (v) => setState(() => _radar = v),
      );

  // Indicative "impact zone" only — the server gives a point, not a
  // measured radius; this is not real affected-area data.
  double _zoneRadiusM(String severity) {
    switch (severity) {
      case 'critical':
        return 4000;
      case 'high':
        return 3000;
      case 'medium':
        return 2000;
      default:
        return 1200;
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(disruptionsListProvider(const DisruptionsQuery()));
    final all = (async.valueOrNull ?? const <Disruption>[]).where((d) => d.lat != null && d.lon != null).toList();
    final pins = _filter == null ? all : all.where((d) => d.status == _filter).toList();
    final activeCount = all.where((d) => d.status == DisruptionApiStatus.active).length;
    final theme = resolveMapTheme(_mode, _weather);

    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: _nerCenter,
              initialZoom: _nerZoom,
              minZoom: 4,
              maxZoom: 18,
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
              onTap: (_, __) {
                if (_selected != null) setState(() => _selected = null);
              },
              onPositionChanged: (camera, _) {
                final crossedThreshold = (camera.rotation.abs() > 0.5) != (_rotation.abs() > 0.5);
                _rotation = camera.rotation;
                if (crossedThreshold) setState(() {});
              },
            ),
            children: [
              TileLayer(
                urlTemplate: theme.style.url,
                subdomains: theme.style.subdomains,
                maxNativeZoom: theme.style.maxNativeZoom,
                retinaMode: RetinaMode.isHighDensity(context),
                userAgentPackageName: 'com.example.pravaah',
              ),
              ...buildStyleOverlays(theme.style),
              if (_radar) const RainRadarLayer(),
              CircleLayer(
                circles: [
                  for (final d in pins)
                    if (d.status != DisruptionApiStatus.resolved)
                      CircleMarker(
                        point: LatLng(d.lat!, d.lon!),
                        radius: _zoneRadiusM(d.severity),
                        useRadiusInMeter: true,
                        color: d.status.pillStatus.color.withValues(alpha: 0.12),
                        borderColor: d.status.pillStatus.color.withValues(alpha: 0.55),
                        borderStrokeWidth: 1.5,
                      ),
                  if (_me != null && _meAccuracy != null)
                    CircleMarker(
                      point: _me!,
                      radius: _meAccuracy!,
                      useRadiusInMeter: true,
                      color: const Color(0xFF3B82F6).withValues(alpha: 0.14),
                      borderColor: const Color(0xFF3B82F6).withValues(alpha: 0.4),
                      borderStrokeWidth: 1,
                    ),
                ],
              ),
              MarkerClusterLayerWidget(
                options: MarkerClusterLayerOptions(
                  maxClusterRadius: 55,
                  size: const Size(46, 46),
                  markers: [
                    for (final d in pins)
                      Marker(
                        point: LatLng(d.lat!, d.lon!),
                        width: 64,
                        height: 64,
                        child: GestureDetector(
                          onTap: () {
                            AppHaptics.tap();
                            setState(() => _selected = d);
                            _flyTo(LatLng(d.lat!, d.lon!), math.max(_mapController.camera.zoom, 11));
                          },
                          child: DisruptionPin(
                            color: d.status.pillStatus.color,
                            icon: disruptionIcon(d.type),
                            pulse: d.status == DisruptionApiStatus.active,
                            selected: _selected?.id == d.id,
                          ),
                        ),
                      ),
                  ],
                  builder: (context, markers) => Container(
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: AppColors.brandGradient,
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.5), blurRadius: 14)],
                    ),
                    child: Text('${markers.length}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                  ),
                ),
              ),
              if (_me != null)
                MarkerLayer(markers: [
                  Marker(
                    point: _me!,
                    width: 22,
                    height: 22,
                    child: Container(
                      decoration: BoxDecoration(
                        color: const Color(0xFF3B82F6),
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white, width: 3),
                        boxShadow: [BoxShadow(color: const Color(0xFF3B82F6).withValues(alpha: 0.6), blurRadius: 10)],
                      ),
                    ),
                  ),
                ]),
              RichAttributionWidget(attributions: [
                TextSourceAttribution(theme.style.attribution),
                const TextSourceAttribution('Weather © Open-Meteo'),
                if (_radar) const TextSourceAttribution('Radar © RainViewer'),
              ]),
            ],
          ),

          IgnorePointer(child: Container(color: theme.tint)),
          if (theme.rain) const RainOverlay(),

          // ---- top scrim -------------------------------------------------
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: Container(
                height: 150,
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.black.withValues(alpha: 0.55), Colors.transparent],
                  ),
                ),
              ),
            ),
          ),

          // ---- header + filter chips --------------------------------------
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Text('Live map', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
                        const SizedBox(width: 10),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: AppColors.confirmed.withValues(alpha: 0.9),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text('$activeCount active', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800)),
                        ),
                        const Spacer(),
                        if (async.isLoading)
                          const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        else
                          _RoundIconButton(icon: Icons.refresh_rounded, onTap: () => ref.invalidate(disruptionsListProvider)),
                      ],
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 34,
                      child: ListView(
                        scrollDirection: Axis.horizontal,
                        children: [
                          if (_weather != null) WeatherChip(weather: _weather!),
                          _FilterChip(label: 'All (${all.length})', selected: _filter == null, onTap: () => setState(() => _filter = null)),
                          for (final s in DisruptionApiStatus.values)
                            _FilterChip(
                              label: '${s.name[0].toUpperCase()}${s.name.substring(1)} (${all.where((d) => d.status == s).length})',
                              selected: _filter == s,
                              onTap: () => setState(() => _filter = s),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          if (async.hasError)
            Positioned(
              top: 130,
              left: 20,
              right: 20,
              child: SafeArea(
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppRadius.md)),
                  child: Text('Could not load disruptions: ${async.error}', style: const TextStyle(color: AppColors.confirmed, fontSize: 12)),
                ),
              ),
            ),

          // ---- right control stack -----------------------------------------
          Positioned(
            right: 16,
            bottom: _selected != null ? 330 : 32,
            child: Column(
              children: [
                if (_rotation.abs() > 0.5) ...[
                  _RoundIconButton(
                    icon: Icons.explore_rounded,
                    rotation: -_rotation * math.pi / 180,
                    onTap: () => _mapController.rotate(0),
                  ),
                  const SizedBox(height: 10),
                ],
                _RoundIconButton(icon: theme.icon, onTap: _pickMode),
                const SizedBox(height: 10),
                _RoundIconButton(icon: Icons.zoom_out_map_rounded, onTap: () => _fitAll(pins)),
                const SizedBox(height: 10),
                _RoundIconButton(icon: Icons.my_location_rounded, filled: true, onTap: _locateMe),
              ],
            ),
          ),

          if (_selected != null)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: _DisruptionSheet(
                key: ValueKey(_selected!.id),
                disruption: _selected!,
                onClose: () => setState(() => _selected = null),
              ).animate().slideY(begin: 0.25, end: 0, duration: 320.ms, curve: Curves.easeOutCubic).fadeIn(duration: 220.ms),
            ),
        ],
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const _FilterChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: GestureDetector(
        onTap: () {
          AppHaptics.tap();
          onTap();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? AppColors.teal600 : Colors.black.withValues(alpha: 0.45),
            borderRadius: BorderRadius.circular(99),
            border: Border.all(color: selected ? AppColors.teal400 : Colors.white24),
          ),
          child: Text(label, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
        ),
      ),
    );
  }
}

class _RoundIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool filled;
  final double rotation;

  const _RoundIconButton({required this.icon, required this.onTap, this.filled = false, this.rotation = 0});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: filled ? AppColors.teal600 : Colors.white,
      shape: const CircleBorder(),
      elevation: 5,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: () {
          AppHaptics.tap();
          onTap();
        },
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Transform.rotate(
            angle: rotation,
            child: Icon(icon, size: 20, color: filled ? Colors.white : AppColors.neutral900),
          ),
        ),
      ),
    );
  }
}

class _DisruptionSheet extends StatelessWidget {
  final Disruption disruption;
  final VoidCallback onClose;

  const _DisruptionSheet({super.key, required this.disruption, required this.onClose});

  @override
  Widget build(BuildContext context) {
    final d = disruption;
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            height: 130,
            width: double.infinity,
            child: Stack(
              fit: StackFit.expand,
              children: [
                SafeAssetImage(AppImages.forDisruptionType(d.type)),
                Container(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.transparent, Colors.black.withValues(alpha: 0.7)],
                    ),
                  ),
                ),
                Positioned(
                  left: 20,
                  bottom: 12,
                  child: Row(
                    children: [
                      Icon(disruptionIcon(d.type), color: Colors.white, size: 20),
                      const SizedBox(width: 8),
                      Text(d.typeLabel, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800)),
                    ],
                  ),
                ),
                Positioned(
                  right: 8,
                  top: 8,
                  child: Material(
                    color: Colors.black38,
                    shape: const CircleBorder(),
                    child: IconButton(icon: const Icon(Icons.close_rounded, size: 18, color: Colors.white), onPressed: onClose),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    StatusPill(status: d.status.pillStatus, pulse: d.status == DisruptionApiStatus.active),
                    const SizedBox(width: 10),
                    Text('Severity: ${d.severity[0].toUpperCase()}${d.severity.substring(1)}',
                        style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                  ],
                ),
                if (d.confidence != null) ...[
                  const SizedBox(height: 12),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(
                      value: d.confidence!.clamp(0.0, 1.0),
                      minHeight: 6,
                      color: AppColors.teal600,
                      backgroundColor: AppColors.neutral100,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text('Confidence ${(d.confidence! * 100).toStringAsFixed(0)}%',
                      style: const TextStyle(color: AppColors.neutral600, fontSize: 11.5)),
                ],
                if (d.startedAt != null) ...[
                  const SizedBox(height: 10),
                  Text('Started: ${d.startedAt!.toLocal().toString().split('.').first}',
                      style: const TextStyle(color: AppColors.neutral600, fontSize: 12)),
                ],
                if (d.expectedClearAt != null) ...[
                  const SizedBox(height: 6),
                  Text('Expected clear: ${d.expectedClearAt!.toLocal().toString().split('.').first}',
                      style: const TextStyle(color: AppColors.neutral600, fontSize: 12)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}