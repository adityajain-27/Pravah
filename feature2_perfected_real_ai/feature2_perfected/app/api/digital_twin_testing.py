from __future__ import annotations

from typing import Any, Dict, List
from fastapi import APIRouter, Body

from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.testing.evaluator import Feature2EvaluationEngine
from app.digital_twin.testing.models import Feature2EvaluationSummary, Feature2TestCase

router = APIRouter(prefix="/digital-twin/testing", tags=["Digital Twin Testing"])
engine = Feature2EvaluationEngine()


@router.get("/self-check", response_model=Dict[str, Any])
def feature2_self_check():
    """Expose the integrity rules used by the Feature 2 validation harness."""
    gm = GraphManager.get_instance()
    state = gm.get_state()
    return {
        "status": "READY",
        "feature": "NER Logistics Digital Twin & Cascading Impact Intelligence Engine",
        "current_data_mode": state.data_mode,
        "integrity_rules": {
            "no_fake_road_for_unmatched_gps": True,
            "simulation_does_not_mutate_base_graph": True,
            "non_finite_api_numbers_sanitized": True,
            "rule_optimizer_declared_as_rule_based": True,
            "synthetic_and_real_gis_modes_explicit": True,
            "insufficient_vehicle_data_is_explicit": True,
            "unknown_incident_lookup_is_not_fabricated": True,
        },
        "recommended_real_world_validation": [
            "GPS-to-road matching against known incident coordinates",
            "before/after route and accessibility comparison",
            "isolated village/facility validation",
            "vehicle rerouting validation",
            "supply depletion and resupply validation",
            "resilience and what-if consistency",
            "Feature 1 -> Feature 2 incident handoff",
        ],
    }


@router.post("/evaluate", response_model=Feature2EvaluationSummary)
def evaluate_feature2(cases: List[Feature2TestCase] = Body(...)):
    """Run ground-truth Feature 2 scenarios through the actual adapter + cascade pipeline."""
    return engine.evaluate(cases)


@router.post("/runtime-smoke", response_model=Dict[str, Any])
def runtime_smoke():
    """Fast deterministic end-to-end smoke test for deployment environments such as Colab."""
    cases = [
        Feature2TestCase(
            sample_id="SMOKE_MATCHED",
            source="BUILT_IN_SMOKE",
            data_mode="SYNTHETIC",
            incident_id="SMOKE-INC-001",
            incident_type="LANDSLIDE",
            severity="HIGH",
            accessibility_status="COMPLETELY_BLOCKED",
            latitude=25.1167,
            longitude=94.3667,
            road_name="NH-702",
        ),
        Feature2TestCase(
            sample_id="SMOKE_UNMATCHED",
            source="BUILT_IN_SMOKE",
            data_mode="SYNTHETIC",
            incident_id="SMOKE-INC-002",
            incident_type="FLOOD",
            severity="MEDIUM",
            accessibility_status="DEGRADED",
            latitude=10.0,
            longitude=70.0,
            road_name=None,
        ),
    ]
    summary = engine.evaluate(cases)
    return {
        "status": "PASS" if summary.failed_samples == 0 else "FAIL",
        "summary": summary.model_dump(mode="json"),
    }
