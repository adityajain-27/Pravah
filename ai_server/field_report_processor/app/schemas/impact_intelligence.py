from typing import Any
from pydantic import BaseModel
class ImpactIntelligence(BaseModel):
    report_id: str
    multimodal_understanding: dict[str, Any]
    spatial_evidence_intelligence: dict[str, Any]
    impact_zone: dict[str, Any]
    gis_impact: dict[str, Any]
    map_geojson: dict[str, Any]
