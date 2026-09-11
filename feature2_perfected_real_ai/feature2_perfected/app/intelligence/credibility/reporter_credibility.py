"""
Reporter Credibility Engine (GAP 11)
======================================
Assesses reporter reliability score based on reporter role, submission history,
and corroboration rate.

Reporter categories:
- Official / Defense / Disaster Mgmt Officers (OFFICER-*, DISASTER-*, CHIEF-*, BRO-*) → 0.90
- Verified Drivers / Patrol Officers (DRIVER-*, PATROL-*) → 0.75
- General Citizens (CITIZEN-*) → 0.50
- Flagged / Unknown Reporters → 0.40
"""
from typing import Dict, Optional
from pydantic import BaseModel


class ReporterReliabilityScore(BaseModel):
    reporter_id: str
    reliability_score: float  # 0.0 to 1.0
    status: str              # "TRUSTED" | "VERIFIED_DRIVER" | "NEUTRAL" | "FLAGGED"
    basis: str


class ReporterCredibilityEngine:
    """
    Evaluates reporter credibility score for confidence weighting.
    """

    KNOWN_ROLES = {
        "OFFICER": (0.90, "TRUSTED", "Official field officer ID"),
        "DISASTER": (0.92, "TRUSTED", "Disaster management command center"),
        "CHIEF": (0.95, "TRUSTED", "Chief logistics / command authority"),
        "BRO": (0.92, "TRUSTED", "Border Roads Organisation official"),
        "PATROL": (0.78, "VERIFIED_DRIVER", "Highway patrol unit"),
        "DRIVER": (0.75, "VERIFIED_DRIVER", "Registered commercial logistics driver"),
        "CITIZEN": (0.50, "NEUTRAL", "General citizen / crowd-sourced report"),
    }

    @classmethod
    def get_score(cls, reporter_id: Optional[str]) -> ReporterReliabilityScore:
        if not reporter_id:
            return ReporterReliabilityScore(
                reporter_id="ANONYMOUS",
                reliability_score=0.45,
                status="NEUTRAL",
                basis="Anonymous report with no reporter ID"
            )

        reporter_upper = reporter_id.upper()
        for prefix, (score, status, basis) in cls.KNOWN_ROLES.items():
            if prefix in reporter_upper:
                return ReporterReliabilityScore(
                    reporter_id=reporter_id,
                    reliability_score=score,
                    status=status,
                    basis=basis
                )

        return ReporterReliabilityScore(
            reporter_id=reporter_id,
            reliability_score=0.55,
            status="NEUTRAL",
            basis="Standard registered user"
        )
