from __future__ import annotations

"""
votes/processor.py

Handles peer upvote/downvote processing on field reports.

Key behaviours:
  - Votes are weighted by the voter's own dynamic trust R(voter).
  - Report credibility Cr ∈ [-1, 1] updates via tanh accumulation.
  - Voting window is enforced: closed if disruption has decayed/resolved
    or if elapsed time > min(decay_time_hrs, 2 * half_life) since disruption start.
  - If credibility delta causes report evidentiary weight W to shift significantly,
    disruption ES and speed_alpha are recomputed.
"""

import logging
import math
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from field_report_processor.app.db import (
    save_votes_table_row,
    get_vote_counts,
    update_report_credibility,
    get_voting_window_open,
    recompute_disruption_evidence_score,
    update_disruption_speed_alpha,
    get_reporter_trust,
    DB_TO_INCIDENT,
    SEVERITY_TO_DB,
)
from field_report_processor.app.trust.reporter_trust import compute_reporter_trust
from field_report_processor.app.speed_alpha.disruption_severity import get_disruption_severity

logger = logging.getLogger(__name__)


async def process_vote(
    db: AsyncSession,
    report_id: str,
    voter_id: str,
    vote: int,
    comment: str | None = None,
) -> dict:
    """
    Process a peer upvote (+1) or downvote (-1) on a field report.

    Steps:
      1. Enforce voting window — reject if window has closed.
      2. Fetch voter's dynamic trust R(voter) to weight the vote.
      3. Store vote in report_votes table.
      4. Update report credibility Cr via weighted tanh accumulation.
      5. Recompute report evidentiary weight W from (R, Q, new Cr).
      6. If W changed enough: recompute disruption ES and speed_alpha.

    Returns summary dict with updated scores.
    """
    if vote not in (1, -1):
        raise ValueError("vote must be +1 or -1")

    # ── 1. Enforce voting window ───────────────────────────────────────────
    window_open = await get_voting_window_open(db, report_id)
    if not window_open:
        return {
            "error": "voting_window_closed",
            "message": "The voting window for this report has expired.",
        }

    # ── 2. Voter trust ─────────────────────────────────────────────────────
    voter_row = await get_reporter_trust(db, voter_id)
    voter_trust = compute_reporter_trust(voter_row) if voter_row else {"reputation": 0.40}
    r_voter = voter_trust["reputation"]

    # ── 3. Store vote (upsert — a voter can change their mind once) ────────
    await save_votes_table_row(db, report_id, voter_id, vote, comment)

    # ── 4. Update report credibility Cr via weighted vote ─────────────────
    delta = vote * r_voter  # weighted vote: ±R(voter)
    new_cr = await update_report_credibility(db, report_id, delta)

    # ── 5. Recompute report W and check if disruption needs update ─────────
    row = await db.execute(
        text("""
        SELECT reporter_trust_at_submit,
               quality_score,
               COALESCE(report_quality_score, 0.0)
        FROM field_reports
        WHERE client_report_id::text = :id
        """),
        {"id": report_id},
    )
    res = row.fetchone()
    r = float(res[0] or 0.40) if res else 0.40
    q = float(res[1] or res[2] or 0.0) if res else 0.0

    # W = clamp((R*Q) * (1 + 0.5*Cr), 0, 1)
    new_w = max(0.0, min(1.0, (r * q) * (1.0 + 0.5 * new_cr)))

    # ── 6. Update disruption if weight shifted ─────────────────────────────
    updated_disruption = await _update_parent_disruption(db, report_id, new_w)

    up, down = await get_vote_counts(db, report_id)
    return {
        "credibility_score": new_cr,
        "evidentiary_weight": round(new_w, 4),
        "upvotes": up,
        "downvotes": down,
        "disruption_updated": updated_disruption,
    }


async def _update_parent_disruption(
    db: AsyncSession, report_id: str, new_w: float
) -> bool:
    """
    Update the weight of this report's evidence row in disruption_evidence,
    then recompute the disruption's ES and speed_alpha.
    Returns True if update was performed.
    """
    # Update the weight in disruption_evidence
    res = await db.execute(
        text("""
        UPDATE disruption_evidence
           SET weight = :w
         WHERE source_report_id = CAST(:report_id AS uuid)
        RETURNING disruption_id, disruption_id
        """),
        {"w": new_w, "report_id": report_id},
    )
    row = res.fetchone()
    if not row:
        return False

    disruption_id = row[0]

    # Fetch disruption type and severity for D_s
    dis = await db.execute(
        text("""
        SELECT type::text, severity::text
        FROM disruptions
        WHERE disruption_id = :id
        """),
        {"id": disruption_id},
    )
    drow = dis.fetchone()
    if not drow:
        return False

    db_to_incident = DB_TO_INCIDENT
    db_to_sev = {v: k for k, v in SEVERITY_TO_DB.items()}
    incident = db_to_incident.get(drow[0], "OTHER")
    severity = db_to_sev.get(drow[1], "UNKNOWN")
    d_s = get_disruption_severity(incident, severity)

    es = await recompute_disruption_evidence_score(db, disruption_id)
    await update_disruption_speed_alpha(db, disruption_id, d_s, es)
    await db.commit()
    return True


async def get_vote_summary(db: AsyncSession, report_id: str) -> dict:
    """Return vote counts, current credibility, and evidentiary weight for a report."""
    up, down = await get_vote_counts(db, report_id)
    total = up + down

    row = await db.execute(
        text("""
        SELECT credibility_score, quality_score, reporter_trust_at_submit
        FROM field_reports
        WHERE client_report_id::text = :id
        """),
        {"id": report_id},
    )
    res = row.fetchone()
    cr = float(res[0] or 0.0) if res else 0.0
    q = float(res[1] or 0.0) if res else 0.0
    r = float(res[2] or 0.40) if res else 0.40
    w = max(0.0, min(1.0, (r * q) * (1.0 + 0.5 * cr)))

    return {
        "upvotes": up,
        "downvotes": down,
        "credibility_score": round(cr, 4),
        "evidentiary_weight": round(w, 4),
    }
