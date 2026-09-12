"""
Historical report retrieval — replaces MemoryStore.nearby() with a
PostGIS DB query.  The returned list of dicts has the same keys that
fusion.py's loop body expects.
"""

from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.config import TEMPORAL_WINDOW_HOURS, HISTORICAL_RADIUS_M
from field_report_processor.app.db import nearby_reports, _as_naive_utc


async def retrieve(db: AsyncSession, report) -> list[dict]:
    """
    Return nearby historical field reports from the DB.

    Filters:
      - Within HISTORICAL_RADIUS_M metres (via ST_DWithin in the query)
      - Captured within the last TEMPORAL_WINDOW_HOURS hours
      - Excludes the current report itself
    """
    if report.latitude is None:
        return []

    since = _as_naive_utc(report.timestamp) - timedelta(hours=TEMPORAL_WINDOW_HOURS)

    return await nearby_reports(
        db=db,
        lat=report.latitude,
        lon=report.longitude,
        since=since,
        radius_m=HISTORICAL_RADIUS_M,
        exclude_report_id=report.report_id,
    )
