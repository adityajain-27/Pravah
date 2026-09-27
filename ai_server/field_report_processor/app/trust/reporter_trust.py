from __future__ import annotations

from typing import Any

ROLE_BASELINE_TRUST: dict[str, float] = {
    "state_officer": 0.95,
    "district_officer": 0.92,
    "pwd_engineer": 0.88,
    "logistician": 0.85,
    "driver": 0.60,
    "citizen": 0.40,
    "admin": 0.90,
    "fallback": 0.50,
}


def compute_reporter_trust(user_row: dict[str, Any] | None) -> dict[str, Any]:
    """Compute R(u) — the dynamic reputation score for a reporter."""
    if not user_row:
        return {"reputation": 0.40, "baseline_trust": 0.50, "beta_mean": 0.80, "role": "unknown"}

    role = user_row.get("role", "unknown")
    t_b = ROLE_BASELINE_TRUST.get(role, ROLE_BASELINE_TRUST["fallback"])

    alpha = float(user_row.get("reliability_alpha", 1.0))
    beta = float(user_row.get("reliability_beta", 1.0))

    mu = alpha / (alpha + beta) if (alpha + beta) > 0 else 0.5

    r = t_b * mu
    r = max(0.05, min(t_b, r))

    return {
        "reputation": r,
        "baseline_trust": t_b,
        "beta_mean": mu,
        "role": role,
    }

def compute_report_weight(r: float, q: float, cr: float = 0.0) -> float:
    """
    Compute the evidentiary weight W of a field report.
    W = clamp((R * Q) * (1.0 + 0.5 * Cr), 0.0, 1.0)
    """
    w = (r * q) * (1.0 + 0.5 * cr)
    return max(0.0, min(1.0, round(w, 4)))
