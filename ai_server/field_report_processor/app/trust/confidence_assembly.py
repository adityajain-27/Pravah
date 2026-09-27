from __future__ import annotations

from typing import Any


def assemble_confidence(r: float, q: float, a: float, p: float) -> dict[str, Any]:
    """Compute the unified report-level confidence score C."""
    c = 0.30 * r + 0.30 * q + 0.25 * a + 0.15 * p
    return {
        "confidence_score": round(c, 4),
        "reporter_trust": r,
        "report_quality": q,
        "agreement_score": a,
        "upvote_proportion": p,
    }
