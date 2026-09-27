from __future__ import annotations
"""
decay_runner.py

Bulk temporal decay sweep and scheduled job runner for active disruptions.
Combines the sweep logic and APScheduler async scheduler into a single module.
"""

import logging
from datetime import datetime, timezone
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from field_report_processor.app.db import (
    get_active_disruptions_for_decay,
    mark_disruption_resolved,
    upsert_segment_speeds,
    DB_TO_INCIDENT,
    SEVERITY_TO_DB,
)
from field_report_processor.app.speed_alpha.decay import apply_decay, get_clearance_hours

logger = logging.getLogger(__name__)


async def run_decay_sweep(db: AsyncSession) -> dict:
    """
    Bulk temporal decay sweep over all active disruptions.

    For each active disruption:
      - Compute elapsed hours since disruptions.started_at (NEVER updated_at).
      - Apply exponential decay to the stored alpha_0 (disruptions.speed_alpha).
      - If alpha >= 0.99 OR elapsed >= clearance_hours:
          Mark disruption resolved, restore all segments to base speed.
      - Otherwise:
          For each affected segment, track minimum alpha across all disruptions
          (a segment affected by multiple incidents takes the worst penalty).

    Returns summary dict.
    """
    disruptions = await get_active_disruptions_for_decay(db)
    db_to_severity = {v: k for k, v in SEVERITY_TO_DB.items()}
    now = datetime.now(timezone.utc)

    segment_alphas: dict[int, float] = {}
    resolved_count = 0
    processed_count = len(disruptions)

    for d in disruptions:
        disruption_id = d["disruption_id"]
        incident_type = DB_TO_INCIDENT.get(d["type"], "OTHER")
        severity = db_to_severity.get(d["severity"], "UNKNOWN")

        # alpha_0 is the initial speed degradation at the time of the first report.
        # Use disruptions.speed_alpha as stored; fallback to confidence-based estimate.
        breakdown = d.get("confidence_breakdown") or {}
        alpha_0 = float(
            d.get("speed_alpha")
            or breakdown.get("alpha_at_report")
            or (1.0 - float(d.get("confidence", 0.0) or 0.0))
        )

        # STRICTLY use started_at — the inception timestamp, never overwritten.
        started_at = d["started_at"]
        if started_at is None:
            logger.warning("Disruption %d has no started_at — skipping decay", disruption_id)
            continue
        if started_at.tzinfo is None:
            started_at = started_at.replace(tzinfo=timezone.utc)

        elapsed_hours = (now - started_at).total_seconds() / 3600.0
        clearance_hours = get_clearance_hours(incident_type, severity)

        # Apply decay formula
        alpha = apply_decay(alpha_0, started_at, now, incident_type, severity)

        if alpha >= 0.99 or elapsed_hours >= clearance_hours:
            # Fully recovered — mark resolved and restore speeds
            await mark_disruption_resolved(db, disruption_id)
            # Also update speed_alpha on the disruption row itself
            await db.execute(
                text("UPDATE disruptions SET speed_alpha = 1.0 WHERE disruption_id = :id"),
                {"id": disruption_id},
            )
            resolved_count += 1
            logger.info(
                "Disruption %d resolved after %.1f hrs (clearance=%.1f)",
                disruption_id, elapsed_hours, clearance_hours,
            )
            # Restore segments to alpha = 1.0
            for seg_id in d.get("affected_segment_ids", []):
                sid = int(seg_id)
                segment_alphas[sid] = max(segment_alphas.get(sid, 1.0), 1.0)
        else:
            # Still active — take minimum alpha per segment
            # (segment affected by multiple disruptions gets worst penalty)
            await db.execute(
                text("UPDATE disruptions SET speed_alpha = :a WHERE disruption_id = :id"),
                {"id": disruption_id, "a": alpha},
            )
            for seg_id in d.get("affected_segment_ids", []):
                sid = int(seg_id)
                if sid not in segment_alphas:
                    segment_alphas[sid] = alpha
                else:
                    segment_alphas[sid] = min(segment_alphas[sid], alpha)

    if segment_alphas:
        pairs = [(k, v) for k, v in segment_alphas.items()]
        await upsert_segment_speeds(db, pairs)
        await db.commit()

    return {
        "disruptions_processed": processed_count,
        "segments_updated": len(segment_alphas),
        "disruptions_resolved": resolved_count,
    }


def create_decay_scheduler(session_factory) -> AsyncIOScheduler:
    """Create and configure the background decay scheduler."""
    scheduler = AsyncIOScheduler()

    async def _run():
        async with session_factory() as db:
            result = await run_decay_sweep(db)
            logger.info("Decay sweep: %s", result)

    scheduler.add_job(_run, "interval", minutes=15, id="decay_sweep")
    return scheduler
