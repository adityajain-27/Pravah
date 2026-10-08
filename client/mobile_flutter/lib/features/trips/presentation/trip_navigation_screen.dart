import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/network/socket_providers.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/models/disruption.dart';
import '../../../shared/models/route_plan.dart';
import '../../../shared/models/trip.dart';
import '../../../shared/widgets/glass_card.dart';
import '../../map/data/weather_repository.dart';
import '../../map/presentation/map_pins.dart';
import '../../map/presentation/map_styles.dart';
import '../../map/presentation/map_theme.dart';
import '../../map/presentation/rain_overlay.dart';
import '../../map/state/disruption_providers.dart';
import '../data/route_repository.dart';
import '../data/trips_repository.dart';
import '../services/turn_instructions.dart';
import '../state/trip_providers.dart';
import 'route_flow_layer.dart';

const _distance = Distance();
const _arrivalThresholdM = 40.0;
const _offRouteThresholdM = 90.0;

class TripNavigationScreen extends ConsumerStatefulWidget {
  final int tripId;
  const TripNavigationScreen({super.key, required this.tripId});

  @override
  ConsumerState<TripNavigationScreen> createState() => _TripNavigationScreenState();
}

class _Insight {
  final IconData icon;
  final String label;
  final String value;
  const _Insight(this.icon, this.label, this.value);
}

class _TripNavigationScreenState extends ConsumerState<TripNavigationScreen> with SingleTickerProviderStateMixin {
  final _mapController = MapController();
  final _routeRepo = RouteRepository();
  final _weatherRepo = WeatherRepository();
  late final AnimationController _glide = AnimationController(vsync: this, duration: const Duration(milliseconds: 1000));
  final ValueNotifier<LatLng?> _shown = ValueNotifier(null);

  Trip? _trip;
  RoutePlan? _route;
  Object? _error;
  bool _loading = true;
  bool _followMe = true;
  bool _headingUp = false;
  bool _arrived = false;
  bool _offRoute = false;

  MapMode _mode = MapMode.auto;
  WeatherNow? _weather;

  // Road-projected geometry: cumulative distance (metres) to each vertex
  // of route.geometry, built once per route so "how far along the road"
  // queries are cheap lookups instead of repeated Haversine sums.
  List<double> _cum = const [];
  // Disruption id -> distance along the road from the route's start —
  // only for disruptions within ~500m of the route line. Rebuilt only
  // when the route or the disruption set actually changes (see _disSig).
  Map<int, double> _disAlong = const {};
  int _disSig = 0;

  LatLng? _position;
  LatLng? _lastPoint;
  int _stepIndex = 1; // 0 is "depart", already behind us once moving
  int _progressIdx = 0;
  double _heading = 0;
  double _speedKmh = 0;
  double _maxSpeedKmh = 0;
  double _travelledM = 0;
  DateTime? _startedAt;
  int _insightIdx = 0;
  int _offCount = 0;

  bool _rerouting = false;
  DateTime _lastReroute = DateTime.fromMillisecondsSinceEpoch(0);
  String? _notice;

  StreamSubscription<Position>? _posSub;
  StreamSubscription<Map<String, dynamic>>? _rerouteSub;
  Timer? _insightTimer;
  Timer? _weatherTimer;
  Timer? _disPollTimer;
  Timer? _noticeTimer;

  @override
  void initState() {
    super.initState();
    // Real-time: the driver's own trip getting rerouted around a fresh
    // disruption (incidents.service.js's background reroute job) is
    // pushed straight to this device as "TRIP_REROUTED" — react to it
    // live instead of waiting for the 60s safety poll below.
    _rerouteSub = ref.read(socketServiceProvider).onTripRerouted.listen((p) {
      if ('${p['trip_id']}' == '${widget.tripId}') {
        _reroute((p['reason'] as String?) ?? 'Disruption detected on your route — path updated');
      }
    });
    _load();
  }

  @override
  void dispose() {
    _posSub?.cancel();
    _rerouteSub?.cancel();
    _insightTimer?.cancel();
    _weatherTimer?.cancel();
    _disPollTimer?.cancel();
    _noticeTimer?.cancel();
    _glide.dispose();
    _shown.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      Trip? cached;
      for (final t in ref.read(myTripsProvider).valueOrNull ?? const <Trip>[]) {
        if (t.id == widget.tripId) {
          cached = t;
          break;
        }
      }
      final trip = cached ?? await ref.read(tripsRepositoryProvider).getById(widget.tripId);
      if (trip.origin == null || trip.destination == null) {
        throw StateError('This trip has no resolved route coordinates yet.');
      }

      Position? current;
      try {
        current = await Geolocator.getCurrentPosition(
          desiredAccuracy: LocationAccuracy.high,
        );
      } catch (_) {
        // No fix yet — start the route from the trip's own origin instead
        // of blocking navigation entirely on a GPS lock.
      }

      // Router only has North-East India road data. A GPS fix outside it
      // (e.g. testing from elsewhere) would always fail, so start from the
      // trip's own origin in that case.
      final c = current;
      final inNer = c != null &&
          c.latitude >= 21.5 &&
          c.latitude <= 29.6 &&
          c.longitude >= 88.0 &&
          c.longitude <= 97.6;
      final from = inNer ? LatLng(c!.latitude, c.longitude) : LatLng(trip.origin!.lat, trip.origin!.lng);
      final to = LatLng(trip.destination!.lat, trip.destination!.lng);
      final route = await _routeRepo.getRoute(from: from, to: to);
      if (route.steps.isEmpty || route.geometry.length < 2) throw StateError('Router returned an empty route.');

      if (!mounted) return;
      setState(() {
        _trip = trip;
        _route = route;
        _position = from;
        _lastPoint = from;
        _cum = _buildCum(route);
        _disSig = 0;
        _stepIndex = route.steps.length > 1 ? 1 : 0;
        _progressIdx = 0;
        _offRoute = false;
        _offCount = 0;
        _arrived = false;
        _startedAt ??= DateTime.now();
        _loading = false;
      });
      _shown.value = from;
      _startPositionStream();
      _startTimers();
      _loadWeather();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _mapController.move(from, 16);
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err;
        _loading = false;
      });
    }
  }

  void _startTimers() {
    _insightTimer?.cancel();
    _weatherTimer?.cancel();
    _disPollTimer?.cancel();
    _insightTimer = Timer.periodic(const Duration(milliseconds: 4500), (_) {
      if (mounted) setState(() => _insightIdx++);
    });
    _weatherTimer = Timer.periodic(const Duration(minutes: 10), (_) => _loadWeather());
    // Server has no "disruption:new" event, only a reroute-finished one —
    // this is the safety net that eventually surfaces a fresh disruption
    // near the route even if no reroute batch touches this trip.
    _disPollTimer = Timer.periodic(const Duration(seconds: 60), (_) => ref.invalidate(disruptionsListProvider));
  }

  Future<void> _loadWeather() async {
    final at = _position ?? _route?.geometry.first;
    if (at == null) return;
    try {
      final w = await _weatherRepo.fetch(at);
      if (mounted) setState(() => _weather = w);
    } catch (_) {}
  }

  void _startPositionStream() {
    _posSub?.cancel();
    _posSub = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 3),
    ).listen(_onPosition, onError: (_) {});
  }

  // --- road-projected geometry helpers ----------------------------------

  double _hav(LatLng a, LatLng b) {
    const r = 6371000.0;
    final dLat = (b.latitude - a.latitude) * math.pi / 180;
    final dLng = (b.longitude - a.longitude) * math.pi / 180;
    final s = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(a.latitude * math.pi / 180) * math.cos(b.latitude * math.pi / 180) * math.sin(dLng / 2) * math.sin(dLng / 2);
    return 2 * r * math.asin(math.sqrt(s));
  }

  /// Cumulative distance (metres) from route start to each geometry
  /// vertex — built once per route so later "distance along the road"
  /// lookups are O(1) instead of re-summing every time.
  List<double> _buildCum(RoutePlan r) {
    final c = List<double>.filled(r.geometry.length, 0);
    for (var i = 1; i < r.geometry.length; i++) {
      c[i] = c[i - 1] + _hav(r.geometry[i - 1], r.geometry[i]);
    }
    return c;
  }

  /// Projects point [p] onto segment a→b in a local flat-earth
  /// approximation (fine at road-segment scale) — returns the
  /// perpendicular distance in metres and how far along the segment
  /// (0..1) the closest point sits.
  ({double dist, double t}) _project(LatLng p, LatLng a, LatLng b) {
    const k = 111320.0; // metres per degree of latitude, ~constant locally
    final cosLat = math.cos(p.latitude * math.pi / 180);
    final ax = (a.longitude - p.longitude) * k * cosLat, ay = (a.latitude - p.latitude) * k;
    final bx = (b.longitude - p.longitude) * k * cosLat, by = (b.latitude - p.latitude) * k;
    final dx = bx - ax, dy = by - ay;
    final len2 = dx * dx + dy * dy;
    final t = len2 == 0 ? 0.0 : (-(ax * dx + ay * dy) / len2).clamp(0.0, 1.0);
    final cx = ax + t * dx, cy = ay + t * dy;
    return (dist: math.sqrt(cx * cx + cy * cy), t: t);
  }

  double? _alongNow(RoutePlan route) {
    if (_position == null || _cum.length != route.geometry.length || _cum.isEmpty) return null;
    final scale = _cum.last == 0 ? 1.0 : route.distanceM / _cum.last;
    final i = _progressIdx.clamp(0, _cum.length - 1);
    if (i >= _cum.length - 1) return _cum[i] * scale;
    final pr = _project(_position!, route.geometry[i], route.geometry[i + 1]);
    return (_cum[i] + pr.t * (_cum[i + 1] - _cum[i])) * scale;
  }

  /// Each nearby (within 500m) disruption's own "distance along the
  /// road from route start", found by projecting it onto whichever
  /// route segment it sits closest to — a real road-relative distance,
  /// not a straight-line distance from the vehicle.
  Map<int, double> _indexDisruptions(RoutePlan route, List<Disruption> ds) {
    final out = <int, double>{};
    if (_cum.length != route.geometry.length || _cum.isEmpty) return out;
    final scale = _cum.last == 0 ? 1.0 : route.distanceM / _cum.last;
    final g = route.geometry;
    for (final d in ds) {
      if (d.status == DisruptionApiStatus.resolved) continue;
      final p = LatLng(d.lat!, d.lon!);
      var bestDist = 500.0;
      double? bestAlong;
      for (var i = 0; i < g.length - 1; i++) {
        // cheap bounding-box skip (~0.02° ~ 2km) before the real projection math
        final da = g[i].latitude - p.latitude, db = g[i + 1].latitude - p.latitude;
        if (da.abs() > 0.02 && db.abs() > 0.02 && da * db > 0) continue;
        final oa = g[i].longitude - p.longitude, ob = g[i + 1].longitude - p.longitude;
        if (oa.abs() > 0.02 && ob.abs() > 0.02 && oa * ob > 0) continue;
        final pr = _project(p, g[i], g[i + 1]);
        if (pr.dist < bestDist) {
          bestDist = pr.dist;
          bestAlong = (_cum[i] + pr.t * (_cum[i + 1] - _cum[i])) * scale;
        }
      }
      if (bestAlong != null) out[d.id] = bestAlong;
    }
    return out;
  }

  // --- rerouting ----------------------------------------------------------

  Future<void> _reroute(String reason) async {
    if (_rerouting || _trip == null || _route == null) return;
    _rerouting = true;
    try {
      final from = _position ?? _route!.geometry.first;
      final to = LatLng(_trip!.destination!.lat, _trip!.destination!.lng);
      final route = await _routeRepo.getRoute(from: from, to: to);
      if (!mounted || route.steps.isEmpty || route.geometry.length < 2) return;
      setState(() {
        _route = route;
        _cum = _buildCum(route);
        _disSig = 0;
        _stepIndex = route.steps.length > 1 ? 1 : 0;
        _progressIdx = 0;
        _offRoute = false;
        _offCount = 0;
        _notice = reason;
      });
      _lastReroute = DateTime.now();
      AppHaptics.warn();
      _noticeTimer?.cancel();
      _noticeTimer = Timer(const Duration(seconds: 8), () {
        if (mounted) setState(() => _notice = null);
      });
    } catch (_) {
      // Keep the old route live — the driver can still tap Recalculate.
    } finally {
      _rerouting = false;
    }
  }

  // --- live position --------------------------------------------------------

  // Route pe forward window me sabse paas ka vertex — gaadi road pe chipki dikhe.
  ({LatLng point, int idx}) _snap(RoutePlan route, LatLng p) {
    var best = _progressIdx;
    var bd = double.infinity;
    final end = math.min(route.geometry.length, _progressIdx + 250);
    for (var i = _progressIdx; i < end; i++) {
      final d = _distance(p, route.geometry[i]);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return bd < 45 ? (point: route.geometry[best], idx: best) : (point: p, idx: _progressIdx);
  }

  double _zoomFor() => _speedKmh > 60 ? 14.6 : (_speedKmh > 30 ? 15.4 : 16.3);

  void _glideTo(LatLng to) {
    final from = _shown.value ?? to;
    final lat = Tween(begin: from.latitude, end: to.latitude);
    final lng = Tween(begin: from.longitude, end: to.longitude);
    final z0 = _followMe ? _mapController.camera.zoom : 0.0;
    final z = Tween(begin: z0, end: _zoomFor());
    final curve = CurvedAnimation(parent: _glide, curve: Curves.linear);
    void tick() {
      final p = LatLng(lat.evaluate(curve), lng.evaluate(curve));
      _shown.value = p;
      if (_followMe) _mapController.move(p, z.evaluate(curve));
    }

    _glide.reset();
    _glide.addListener(tick);
    _glide.forward().whenComplete(() => _glide.removeListener(tick));
  }

  void _onPosition(Position position) {
    final route = _route;
    if (route == null || !mounted) return;
    final raw = LatLng(position.latitude, position.longitude);
    final speed = position.speed.isFinite && position.speed >= 0 ? position.speed * 3.6 : 0.0;

    var stepIndex = _stepIndex;
    if (stepIndex < route.steps.length - 1 && _distance(raw, route.steps[stepIndex].location) < _arrivalThresholdM) {
      stepIndex++;
      AppHaptics.confirm();
    }

    var nearest = double.infinity;
    for (final g in route.geometry) {
      final d = _distance(raw, g);
      if (d < nearest) nearest = d;
    }

    final snap = _snap(route, raw);

    if (_lastPoint != null) {
      final moved = _distance(_lastPoint!, raw);
      if (moved > 2) _travelledM += moved;
    }
    _lastPoint = raw;

    var arrived = _arrived;
    if (!arrived && stepIndex == route.steps.length - 1 && _distance(raw, route.steps.last.location) < _arrivalThresholdM) {
      arrived = true;
      AppHaptics.warn();
    }

    setState(() {
      _position = raw;
      _stepIndex = stepIndex;
      _progressIdx = math.max(_progressIdx, snap.idx);
      _offRoute = nearest > _offRouteThresholdM;
      _offCount = nearest > _offRouteThresholdM ? _offCount + 1 : 0;
      _speedKmh = speed;
      _maxSpeedKmh = math.max(_maxSpeedKmh, speed);
      _arrived = arrived;
      if (speed > 1 && position.heading.isFinite && position.heading >= 0) _heading = position.heading;
    });

    _glideTo(snap.point);
    if (_headingUp && speed > 3 && position.heading >= 0) _mapController.rotate(-position.heading);

    // Consistently off the drawn line for a few fixes in a row, and not
    // mid-cooldown from a just-finished reroute — recalculate from here.
    if (_offCount >= 4 && DateTime.now().difference(_lastReroute).inSeconds > 30) {
      _reroute('Route recalculated from your position');
    }
  }

  ({double distanceM, double durationS}) _remaining(RoutePlan route) {
    if (_position == null) return (distanceM: route.distanceM, durationS: route.durationS);
    final n = _stepIndex.clamp(0, route.steps.length - 1);
    var d = _distance(_position!, route.steps[n].location);
    for (var i = n; i < route.steps.length; i++) {
      d += route.steps[i].distanceM;
    }
    final fraction = route.distanceM == 0 ? 0.0 : (d / route.distanceM).clamp(0.0, 1.0);
    return (distanceM: d, durationS: route.durationS * fraction);
  }

  ({Disruption d, double meters})? _ahead(RoutePlan route) {
    final here = _alongNow(route);
    if (here == null) return null;
    ({Disruption d, double meters})? best;
    for (final entry in _disAlong.entries) {
      final m = entry.value - here;
      if (m < -30) continue; // already passed it
      final meters = math.max(m, 0.0);
      if (best == null || meters < best.meters) {
        // Look the disruption back up by id — cheap, list stays small.
        final ds = ref.read(disruptionsListProvider(const DisruptionsQuery())).valueOrNull ?? const <Disruption>[];
        for (final d in ds) {
          if (d.id == entry.key) {
            best = (d: d, meters: meters);
            break;
          }
        }
      }
    }
    return best;
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (_error != null || _route == null || _trip == null) {
      final errorText = _error is RouteException
          ? (_error as RouteException).message
          : _error is StateError
              ? (_error as StateError).message
              : 'Could not build a route. Please try again.';
      return Scaffold(
        appBar: AppBar(title: const Text('Navigate')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.route_rounded, size: 40, color: AppColors.neutral400),
                const SizedBox(height: 12),
                Text(errorText, textAlign: TextAlign.center, style: const TextStyle(color: AppColors.neutral600)),
                const SizedBox(height: 16),
                OutlinedButton(onPressed: _load, child: const Text('Retry')),
              ],
            ),
          ),
        ),
      );
    }

    final route = _route!;
    final trip = _trip!;
    final theme = resolveMapTheme(_mode, _weather);
    final dark = theme.dark;
    final ink = dark ? Colors.white : AppColors.neutral900;
    final sub = dark ? Colors.white60 : AppColors.neutral600;

    final disruptions = (ref.watch(disruptionsListProvider(const DisruptionsQuery())).valueOrNull ?? const <Disruption>[])
        .where((d) => d.lat != null && d.lon != null)
        .toList();

    // Only rebuild the road-projected disruption index when the route or
    // the disruption set actually changed — this is O(segments ×
    // disruptions) and shouldn't run on every GPS tick.
    final sig = Object.hash(identityHashCode(route), Object.hashAll(disruptions.map((d) => d.id)));
    if (sig != _disSig) {
      _disSig = sig;
      _disAlong = _indexDisruptions(route, disruptions);
    }
    final ahead = _ahead(route);

    final remaining = _remaining(route);
    final eta = DateTime.now().add(Duration(seconds: remaining.durationS.round()));
    final progress = route.distanceM == 0 ? 0.0 : (1 - remaining.distanceM / route.distanceM).clamp(0.0, 1.0);

    final n = _stepIndex.clamp(0, route.steps.length - 1);
    final step = route.steps[n];
    final toManeuver = _position == null ? step.distanceM : _distance(_position!, step.location);
    final instruction = buildInstruction(
      maneuverType: step.maneuverType,
      modifier: step.maneuverModifier,
      roadName: step.roadName,
      isLastStep: n == route.steps.length - 1,
    );
    final currentRoad = n > 0 ? route.steps[n - 1].roadName : null;

    final elapsedH = _startedAt == null ? 0.0 : DateTime.now().difference(_startedAt!).inSeconds / 3600;
    final avg = elapsedH > 0.01 ? _travelledM / 1000 / elapsedH : 0.0;
    final w = _weather;

    final insights = <_Insight>[
      _Insight(Icons.schedule_rounded, 'ARRIVAL', 'Reach by ${_clock(eta)} · ${_formatDuration(remaining.durationS)} left'),
      _Insight(Icons.signpost_rounded, 'ON ROAD', currentRoad ?? 'Unnamed road'),
      if (w != null) _Insight(w.icon, 'WEATHER', '${w.label}, ${w.tempC.round()}°C · wind ${w.windKmh.round()} km/h'),
      if (w?.elevationM != null) _Insight(Icons.terrain_rounded, 'TERRAIN ELEVATION', '${w!.elevationM!.round()} m above sea level'),
      if (w?.sunset != null)
        _Insight(
          Icons.wb_twilight_rounded,
          'DAYLIGHT',
          w!.sunset!.isAfter(DateTime.now())
              ? 'Sunset ${_clock(w.sunset!)} · ${_formatDuration(w.sunset!.difference(DateTime.now()).inSeconds.toDouble())} of light left'
              : 'Past sunset — drive with extra care',
        ),
      if (ahead != null) _Insight(disruptionIcon(ahead.d.type), 'AHEAD ON THIS ROAD', '${ahead.d.typeLabel} in ${_formatDistance(ahead.meters)}'),
      _Insight(Icons.speed_rounded, 'THIS TRIP',
          '${(_travelledM / 1000).toStringAsFixed(1)} km covered · avg ${avg.round()} · max ${_maxSpeedKmh.round()} km/h'),
      _Insight(Icons.shield_moon_rounded, 'ROUTE RISK', '${route.risk.riskLabel} · ${route.risk.highRiskSegments} high-risk segments'),
    ];
    final insight = insights[_insightIdx % insights.length];

    final remainingPts = route.geometry.sublist(math.min(_progressIdx, route.geometry.length - 1));
    final traveledPts = route.geometry.sublist(0, math.min(_progressIdx + 1, route.geometry.length));

    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: _position ?? route.geometry.first,
              initialZoom: 16,
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
              onPointerDown: (_, __) => setState(() => _followMe = false),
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
              PolylineLayer(polylines: [
                if (traveledPts.length > 1) Polyline(points: traveledPts, strokeWidth: 6, color: Colors.grey.withValues(alpha: 0.55)),
                Polyline(points: remainingPts, strokeWidth: 20, color: AppColors.teal400.withValues(alpha: 0.20)),
                Polyline(
                  points: remainingPts,
                  strokeWidth: 8,
                  color: AppColors.teal600,
                  borderStrokeWidth: 2.5,
                  borderColor: dark ? Colors.white : const Color(0xFF0B1F2A),
                ),
              ]),
              RouteFlowLayer(points: remainingPts),
              MarkerLayer(markers: [
                for (final d in disruptions)
                  Marker(
                    point: LatLng(d.lat!, d.lon!),
                    width: 64,
                    height: 64,
                    child: DisruptionPin(
                      color: d.status.color,
                      icon: disruptionIcon(d.type),
                      pulse: d.status == DisruptionApiStatus.active,
                    ),
                  ),
                Marker(
                  point: route.geometry.first,
                  width: 22,
                  height: 22,
                  child: Container(
                    decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: AppColors.teal600, width: 5)),
                  ),
                ),
                Marker(
                  point: route.geometry.last,
                  width: 64,
                  height: 64,
                  child: const DisruptionPin(color: AppColors.confirmed, icon: Icons.flag_rounded, pulse: true),
                ),
              ]),
              ValueListenableBuilder<LatLng?>(
                valueListenable: _shown,
                builder: (_, p, __) => MarkerLayer(markers: [
                  if (p != null)
                    Marker(
                      point: p,
                      width: 64,
                      height: 64,
                      child: Transform.rotate(angle: _heading * math.pi / 180, child: const _VehicleMarker()),
                    ),
                ]),
              ),
              RichAttributionWidget(attributions: [
                TextSourceAttribution(theme.style.attribution),
                const TextSourceAttribution('Weather © Open-Meteo'),
              ]),
            ],
          ),

          IgnorePointer(child: Container(color: theme.tint)),
          if (theme.rain) const RainOverlay(),

          // ---- instruction banner -------------------------------------
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 0),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Material(
                      color: Colors.white,
                      shape: const CircleBorder(),
                      elevation: 4,
                      child: InkWell(
                        customBorder: const CircleBorder(),
                        onTap: () => context.pop(),
                        child: const Padding(padding: EdgeInsets.all(10), child: Icon(Icons.close_rounded, size: 20)),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: GlassCard(
                        onDark: true,
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            Container(
                              width: 46,
                              height: 46,
                              decoration: BoxDecoration(gradient: AppColors.brandGradient, borderRadius: BorderRadius.circular(14)),
                              child: Icon(instruction.icon, color: Colors.white, size: 24),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(_formatDistance(toManeuver), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 18)),
                                  Text(
                                    instruction.text,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(color: Colors.white.withValues(alpha: 0.75), fontSize: 12.5),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          // ---- warnings -----------------------------------------------
          Positioned(
            top: 0,
            left: 14,
            right: 14,
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.only(top: 92),
                child: Column(
                  children: [
                    if (_notice != null) _Banner(color: AppColors.teal600, icon: Icons.alt_route_rounded, text: _notice!),
                    if (_offRoute)
                      _Banner(
                        color: AppColors.predicted,
                        icon: Icons.report_problem_rounded,
                        text: 'Off planned route',
                        action: 'Recalculate',
                        onAction: () => _reroute('Route recalculated from your position'),
                      ),
                    if (ahead != null && ahead.meters < 3000)
                      _Banner(
                        color: AppColors.confirmed,
                        icon: disruptionIcon(ahead.d.type),
                        text: '${ahead.d.typeLabel} in ${_formatDistance(ahead.meters)} — drive carefully',
                      ),
                  ],
                ),
              ),
            ),
          ),

          // ---- speed bubble + controls --------------------------------
          Positioned(left: 16, bottom: 236, child: _SpeedBubble(kmh: _speedKmh, dark: dark)),
          Positioned(
            right: 16,
            bottom: 236,
            child: Column(
              children: [
                _MapButton(
                  icon: theme.icon,
                  onTap: () => showMapModeSheet(context: context, current: _mode, weather: _weather, onMode: (m) => setState(() => _mode = m)),
                ),
                const SizedBox(height: 10),
                _MapButton(
                  icon: Icons.explore_rounded,
                  active: _headingUp,
                  onTap: () {
                    setState(() => _headingUp = !_headingUp);
                    if (!_headingUp) _mapController.rotate(0);
                  },
                ),
                const SizedBox(height: 10),
                _MapButton(
                  icon: Icons.my_location_rounded,
                  active: _followMe,
                  onTap: () {
                    setState(() => _followMe = true);
                    if (_shown.value != null) _mapController.move(_shown.value!, _zoomFor());
                  },
                ),
              ],
            ),
          ),

          // ---- bottom ride panel --------------------------------------
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 14),
                  decoration: BoxDecoration(
                    color: dark ? const Color(0xF2101826) : Colors.white,
                    borderRadius: BorderRadius.circular(AppRadius.xl),
                    boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 28, offset: const Offset(0, 10))],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(_arrived ? 'You have arrived' : 'Arrive ${_clock(eta)}',
                                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: ink)),
                                const SizedBox(height: 2),
                                Text(
                                  '${_formatDuration(remaining.durationS)} · ${_formatDistance(remaining.distanceM)} · ${trip.label}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: sub, fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                          _RiskChip(risk: route.risk),
                        ],
                      ),
                      const SizedBox(height: 12),
                      LayoutBuilder(builder: (context, c) {
                        final x = (c.maxWidth - 22) * progress;
                        return SizedBox(
                          height: 22,
                          child: Stack(
                            children: [
                              Positioned(
                                left: 0,
                                right: 0,
                                top: 9,
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(99),
                                  child: LinearProgressIndicator(
                                    value: progress,
                                    minHeight: 4,
                                    color: AppColors.teal500,
                                    backgroundColor: dark ? Colors.white12 : AppColors.neutral100,
                                  ),
                                ),
                              ),
                              AnimatedPositioned(
                                duration: const Duration(milliseconds: 900),
                                left: x,
                                top: 0,
                                child: Container(
                                  width: 22,
                                  height: 22,
                                  decoration: BoxDecoration(color: AppColors.teal600, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
                                  child: const Icon(Icons.local_shipping_rounded, size: 11, color: Colors.white),
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 12),
                      GestureDetector(
                        onTap: () {
                          AppHaptics.tap();
                          setState(() => _insightIdx++);
                        },
                        child: AnimatedSwitcher(
                          duration: const Duration(milliseconds: 400),
                          transitionBuilder: (child, anim) => FadeTransition(
                            opacity: anim,
                            child: SlideTransition(position: Tween(begin: const Offset(0, 0.4), end: Offset.zero).animate(anim), child: child),
                          ),
                          child: Container(
                            key: ValueKey(_insightIdx % insights.length),
                            width: double.infinity,
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: dark ? Colors.white.withValues(alpha: 0.06) : AppColors.neutral100,
                              borderRadius: BorderRadius.circular(AppRadius.md),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 36,
                                  height: 36,
                                  decoration: BoxDecoration(color: AppColors.teal600.withValues(alpha: 0.18), shape: BoxShape.circle),
                                  child: Icon(insight.icon, size: 18, color: AppColors.teal400),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(insight.label, style: TextStyle(fontSize: 10, letterSpacing: 1, fontWeight: FontWeight.w800, color: sub)),
                                      const SizedBox(height: 2),
                                      Text(insight.value,
                                          maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: ink)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

String _clock(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour >= 12 ? 'PM' : 'AM'}';
}

String _formatDistance(double meters) => meters >= 1000 ? '${(meters / 1000).toStringAsFixed(1)} km' : '${meters.round()} m';

String _formatDuration(double seconds) {
  final mins = (seconds / 60).round();
  if (mins >= 60) return '${mins ~/ 60}h ${mins % 60}m';
  return '$mins min';
}

class _Banner extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;
  final String? action;
  final VoidCallback? onAction;
  const _Banner({required this.color, required this.icon, required this.text, this.action, this.onAction});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(AppRadius.md)),
      child: Row(
        children: [
          Icon(icon, color: Colors.white, size: 16),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 12.5, fontWeight: FontWeight.w700))),
          if (action != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(foregroundColor: Colors.white, padding: EdgeInsets.zero, minimumSize: const Size(0, 0)),
              child: Text(action!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
            ),
        ],
      ),
    ).animate().fadeIn(duration: 250.ms).slideY(begin: -0.3, end: 0);
  }
}

class _MapButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool active;
  const _MapButton({required this.icon, required this.onTap, this.active = false});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: active ? AppColors.teal600 : Colors.white,
      shape: const CircleBorder(),
      elevation: 5,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: () {
          AppHaptics.tap();
          onTap();
        },
        child: Padding(padding: const EdgeInsets.all(12), child: Icon(icon, size: 20, color: active ? Colors.white : AppColors.neutral900)),
      ),
    );
  }
}

class _SpeedBubble extends StatelessWidget {
  final double kmh;
  final bool dark;
  const _SpeedBubble({required this.kmh, required this.dark});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 66,
      height: 66,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: dark ? const Color(0xF2101826) : Colors.white,
        border: Border.all(color: AppColors.teal500, width: 3),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 14)],
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text('${kmh.round()}', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, height: 1, color: dark ? Colors.white : AppColors.neutral900)),
          Text('km/h', style: TextStyle(fontSize: 9, color: dark ? Colors.white60 : AppColors.neutral600)),
        ],
      ),
    );
  }
}

class _RiskChip extends StatelessWidget {
  final RouteRiskSummary risk;
  const _RiskChip({required this.risk});

  Color get _color {
    switch (risk.riskLabel) {
      case 'HIGH':
        return AppColors.confirmed;
      case 'MEDIUM':
        return AppColors.predicted;
      case 'LOW':
        return AppColors.resolved;
      default:
        return AppColors.neutral400;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: _color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(99)),
      child: Column(
        children: [
          Icon(Icons.warning_amber_rounded, color: _color, size: 16),
          const SizedBox(height: 2),
          Text(risk.riskLabel, style: TextStyle(color: _color, fontSize: 10, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}

class _VehicleMarker extends StatelessWidget {
  const _VehicleMarker();

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Container(width: 30, height: 30, decoration: BoxDecoration(color: AppColors.teal400.withValues(alpha: 0.5), shape: BoxShape.circle))
            .animate(onPlay: (c) => c.repeat())
            .scale(begin: const Offset(1, 1), end: const Offset(2, 2), duration: 1600.ms)
            .fadeOut(duration: 1600.ms),
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: AppColors.teal600,
            border: Border.all(color: Colors.white, width: 3),
            boxShadow: [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.6), blurRadius: 12)],
          ),
          child: const Icon(Icons.navigation_rounded, color: Colors.white, size: 20),
        ),
      ],
    );
  }
}