import json
import logging
from datetime import datetime, timezone
from typing import List, Dict, Any
from app.schemas.event import IntegrationEvent

logger = logging.getLogger("field_intelligence.events")

class EventPublisher:
    """
    Publishes integration-ready JSON events for downstream systems:
    GIS Team, Routing Engine, Prediction Engine, Trust Engine, Command Center Alert System.
    """

    _event_history: List[IntegrationEvent] = []

    @classmethod
    def publish_event(
        cls,
        event_type: str,
        incident_id: str,
        incident_type: str,
        lat: float,
        lon: float,
        road_id: str,
        road_name: str,
        district: str,
        state: str,
        severity: str,
        accessibility_status: str,
        confidence: float,
        status: str,
        payload: Dict[str, Any] = None
    ) -> IntegrationEvent:

        event = IntegrationEvent(
            event_id=f"EVT-{int(datetime.now().timestamp()*1000)}",
            event_type=event_type,
            incident_id=incident_id,
            incident_type=incident_type,
            latitude=lat,
            longitude=lon,
            road_id=road_id,
            road_name=road_name,
            district=district,
            state=state,
            severity=severity,
            accessibility_status=accessibility_status,
            confidence=confidence,
            status=status,
            timestamp=datetime.now(timezone.utc),
            payload=payload or {}
        )

        cls._event_history.append(event)
        logger.info(f"Published Event [{event.event_type}] for Incident '{incident_id}' -> Targets: {event.affected_targets}")
        return event

    @classmethod
    def get_event_history(cls, limit: int = 50) -> List[IntegrationEvent]:
        return list(reversed(cls._event_history[-limit:]))
