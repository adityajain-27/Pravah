from __future__ import annotations

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class Feature2GroundTruth(BaseModel):
    mapping_status: Optional[str] = None
    expected_road_id: Optional[str] = None
    accessibility_status: Optional[str] = None
    min_isolated_nodes: Optional[int] = None
    max_isolated_nodes: Optional[int] = None
    expect_resilience_drop: Optional[bool] = None
    recommendation_mode: Optional[str] = "RULE_BASED_OPTIMIZATION"


class Feature2TestCase(BaseModel):
    sample_id: str
    source: str = "MANUAL"
    data_mode: str = "REAL_GIS"
    incident_id: str
    incident_type: str = "LANDSLIDE"
    severity: str = "HIGH"
    accessibility_status: str = "COMPLETELY_BLOCKED"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    road_name: Optional[str] = None
    confidence: float = 0.9
    verification_status: str = "VERIFIED"
    ground_truth: Feature2GroundTruth = Field(default_factory=Feature2GroundTruth)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class Feature2TestResult(BaseModel):
    sample_id: str
    source: str
    passed: bool
    mapping_status: str
    matched_edge_id: Optional[str] = None
    matched_road_id: Optional[str] = None
    match_distance_meters: Optional[float] = None
    match_confidence: float = 0.0
    accessibility_status: str
    isolated_nodes_count: int
    resilience_before: float
    resilience_after: float
    resilience_change: float
    recommendation_mode: Optional[str] = None
    checks: Dict[str, Optional[bool]] = Field(default_factory=dict)
    failures: List[str] = Field(default_factory=list)
    latency_ms: float = 0.0
    raw_output: Dict[str, Any] = Field(default_factory=dict)


class Feature2EvaluationSummary(BaseModel):
    total_samples: int
    passed_samples: int
    failed_samples: int
    pass_rate: float
    matched_samples: int
    unmatched_samples: int
    avg_match_confidence: float
    avg_latency_ms: float
    results: List[Feature2TestResult] = Field(default_factory=list)
