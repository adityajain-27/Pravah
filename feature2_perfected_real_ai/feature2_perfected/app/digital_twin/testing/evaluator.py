from __future__ import annotations

import time
from typing import Iterable, List

from app.digital_twin.adapters.feature1_adapter import Feature1IncidentAdapter
from app.digital_twin.cascade.cascade_engine import CascadeImpactEngine
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.testing.models import (
    Feature2EvaluationSummary,
    Feature2TestCase,
    Feature2TestResult,
)


class Feature2EvaluationEngine:
    """
    Deterministic end-to-end evaluator for Feature 2.

    Every sample is isolated by resetting/reinitializing the Digital Twin first,
    then passing a Feature 1-shaped incident through the real adapter and cascade
    engine. No synthetic result is substituted when matching fails.
    """

    def __init__(self):
        self.adapter = Feature1IncidentAdapter()
        self.cascade = CascadeImpactEngine()

    def evaluate_case(self, case: Feature2TestCase) -> Feature2TestResult:
        started = time.perf_counter()
        gm = GraphManager.get_instance()
        gm.reinitialize_with_mode(case.data_mode)

        before_graph, before_nodes, before_edges = gm.get_live_graph_snapshot()
        baseline_resilience = self.cascade.resilience_engine.calculate_resilience(
            before_graph, before_nodes, before_edges
        )

        incident = {
            "incident_id": case.incident_id,
            "incident_type": case.incident_type,
            "severity": case.severity,
            "accessibility_status": case.accessibility_status,
            "latitude": case.latitude,
            "longitude": case.longitude,
            "road_name": case.road_name,
            "confidence": case.confidence,
            "verification_status": case.verification_status,
        }

        _, match = self.adapter.process_feature1_incident(incident, graph_manager=gm)
        matched_edge_id = match.get("matched_edge_id")
        impact = self.cascade.analyze_incident_impact(
            incident_id=case.incident_id,
            matched_edge_id=matched_edge_id,
        )

        checks = {}
        failures: List[str] = []
        truth = case.ground_truth

        def add_check(name: str, value, failure_message: str):
            checks[name] = value
            if value is False:
                failures.append(failure_message)

        if truth.mapping_status is not None:
            ok = match.get("mapping_status") == truth.mapping_status
            add_check("mapping_status", ok, f"Expected mapping {truth.mapping_status}, got {match.get('mapping_status')}")

        if truth.expected_road_id is not None:
            ok = match.get("road_id") == truth.expected_road_id
            add_check("road_id", ok, f"Expected road {truth.expected_road_id}, got {match.get('road_id')}")

        if truth.accessibility_status is not None:
            ok = impact.travel_time_impact.accessibility_status == truth.accessibility_status
            add_check(
                "accessibility_status",
                ok,
                f"Expected accessibility {truth.accessibility_status}, got {impact.travel_time_impact.accessibility_status}",
            )

        isolated_count = impact.connectivity_impact.total_isolated_nodes_count
        if truth.min_isolated_nodes is not None:
            ok = isolated_count >= truth.min_isolated_nodes
            add_check("min_isolated_nodes", ok, f"Expected at least {truth.min_isolated_nodes} isolated nodes, got {isolated_count}")
        if truth.max_isolated_nodes is not None:
            ok = isolated_count <= truth.max_isolated_nodes
            add_check("max_isolated_nodes", ok, f"Expected at most {truth.max_isolated_nodes} isolated nodes, got {isolated_count}")

        if truth.expect_resilience_drop is not None:
            did_drop = impact.network_resilience.resilience_after < baseline_resilience.resilience_after
            ok = did_drop == truth.expect_resilience_drop
            add_check("resilience_drop", ok, f"Expected resilience_drop={truth.expect_resilience_drop}, got {did_drop}")

        recommendation_mode = None
        if impact.recommended_interventions:
            recommendation_mode = impact.recommended_interventions[0].recommendation_mode
        if truth.recommendation_mode is not None and recommendation_mode is not None:
            ok = recommendation_mode == truth.recommendation_mode
            add_check("recommendation_mode", ok, f"Expected recommendation mode {truth.recommendation_mode}, got {recommendation_mode}")

        # Integrity checks always applied.
        if match.get("mapping_status") == "UNMATCHED":
            add_check("unmatched_has_no_edge", matched_edge_id is None, "UNMATCHED incident unexpectedly received an edge")
        add_check(
            "json_safe_travel_time",
            impact.travel_time_impact.new_travel_time_avg_min is None
            or isinstance(impact.travel_time_impact.new_travel_time_avg_min, (int, float)),
            "Travel-time output is not JSON-safe",
        )

        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return Feature2TestResult(
            sample_id=case.sample_id,
            source=case.source,
            passed=not failures,
            mapping_status=match.get("mapping_status", "UNKNOWN"),
            matched_edge_id=matched_edge_id,
            matched_road_id=match.get("road_id"),
            match_distance_meters=match.get("match_distance_meters"),
            match_confidence=float(match.get("match_confidence") or 0.0),
            accessibility_status=impact.travel_time_impact.accessibility_status,
            isolated_nodes_count=isolated_count,
            resilience_before=baseline_resilience.resilience_after,
            resilience_after=impact.network_resilience.resilience_after,
            resilience_change=round(impact.network_resilience.resilience_after - baseline_resilience.resilience_after, 2),
            recommendation_mode=recommendation_mode,
            checks=checks,
            failures=failures,
            latency_ms=latency_ms,
            raw_output={
                "match": match,
                "impact": impact.model_dump(mode="json"),
            },
        )

    def evaluate(self, cases: Iterable[Feature2TestCase]) -> Feature2EvaluationSummary:
        results = [self.evaluate_case(case) for case in cases]
        total = len(results)
        passed = sum(1 for r in results if r.passed)
        matched = sum(1 for r in results if r.mapping_status == "MATCHED")
        confidences = [r.match_confidence for r in results if r.mapping_status == "MATCHED"]
        latencies = [r.latency_ms for r in results]
        return Feature2EvaluationSummary(
            total_samples=total,
            passed_samples=passed,
            failed_samples=total - passed,
            pass_rate=round(passed / total, 4) if total else 0.0,
            matched_samples=matched,
            unmatched_samples=total - matched,
            avg_match_confidence=round(sum(confidences) / len(confidences), 4) if confidences else 0.0,
            avg_latency_ms=round(sum(latencies) / len(latencies), 2) if latencies else 0.0,
            results=results,
        )
