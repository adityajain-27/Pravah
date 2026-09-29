import 'package:latlong2/latlong.dart';

/// One `route.legs[].steps[]` entry — just the fields the turn-by-turn UI
/// actually needs, not the full OSRM step object (intersections,
/// full geometry per step aren't used here; the leg-level geometry drives
/// the drawn polyline instead).
class RouteStep {
  final double distanceM;
  final double durationS;
  final String? roadName;
  final String maneuverType;
  final String? maneuverModifier;
  final LatLng location;

  const RouteStep({
    required this.distanceM,
    required this.durationS,
    required this.maneuverType,
    required this.location,
    this.roadName,
    this.maneuverModifier,
  });

  factory RouteStep.fromJson(Map<String, dynamic> json) {
    final maneuver = json['maneuver'] as Map<String, dynamic>? ?? const {};
    final coords = (maneuver['location'] as List?) ?? const [0, 0];
    return RouteStep(
      distanceM: (json['distance'] as num?)?.toDouble() ?? 0,
      durationS: (json['duration'] as num?)?.toDouble() ?? 0,
      roadName: (json['name'] as String?)?.trim().isEmpty ?? true ? null : json['name'] as String,
      maneuverType: maneuver['type'] as String? ?? 'continue',
      maneuverModifier: maneuver['modifier'] as String?,
      location: LatLng((coords[1] as num).toDouble(), (coords[0] as num).toDouble()),
    );
  }
}

/// Terrain-risk overlay the router service adds on top of raw OSRM
/// output (router/api/routes/route.py#_annotate_risk) — real
/// road-condition scoring, not a client-side guess.
class RouteRiskSummary {
  final double? maxRiskScore;
  final int highRiskSegments;
  final int mediumRiskSegments;
  final String riskLabel; // LOW | MEDIUM | HIGH | UNKNOWN

  const RouteRiskSummary({
    required this.highRiskSegments,
    required this.mediumRiskSegments,
    required this.riskLabel,
    this.maxRiskScore,
  });

  factory RouteRiskSummary.fromJson(Map<String, dynamic>? json) {
    if (json == null) {
      return const RouteRiskSummary(highRiskSegments: 0, mediumRiskSegments: 0, riskLabel: 'UNKNOWN');
    }
    return RouteRiskSummary(
      maxRiskScore: (json['max_risk_score'] as num?)?.toDouble(),
      highRiskSegments: json['high_risk_segments'] as int? ?? 0,
      mediumRiskSegments: json['medium_risk_segments'] as int? ?? 0,
      riskLabel: json['risk_label'] as String? ?? 'UNKNOWN',
    );
  }
}

class RoutePlan {
  final List<LatLng> geometry;
  final List<RouteStep> steps;
  final double distanceM;
  final double durationS;
  final RouteRiskSummary risk;

  const RoutePlan({
    required this.geometry,
    required this.steps,
    required this.distanceM,
    required this.durationS,
    required this.risk,
  });

  factory RoutePlan.fromJson(Map<String, dynamic> json) {
    final routes = json['routes'] as List?;
    if (routes == null || routes.isEmpty) {
      throw StateError('Router returned no routes');
    }
    final route = routes.first as Map<String, dynamic>;

    final geomCoords = (route['geometry'] as Map<String, dynamic>?)?['coordinates'] as List? ?? const [];
    final geometry = geomCoords
        .map((c) => LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble()))
        .toList(growable: false);

    final legs = route['legs'] as List? ?? const [];
    final steps = <RouteStep>[
      for (final leg in legs)
        for (final step in ((leg as Map<String, dynamic>)['steps'] as List? ?? const []))
          RouteStep.fromJson(step as Map<String, dynamic>),
    ];

    return RoutePlan(
      geometry: geometry,
      steps: steps,
      distanceM: (route['distance'] as num?)?.toDouble() ?? 0,
      durationS: (route['duration'] as num?)?.toDouble() ?? 0,
      risk: RouteRiskSummary.fromJson(route['risk_summary'] as Map<String, dynamic>?),
    );
  }
}