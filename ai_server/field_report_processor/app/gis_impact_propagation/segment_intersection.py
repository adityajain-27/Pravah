"""
Segment intersection — replaced file-based GeoJSON loading with a PostGIS
DB query.  The public API (load_and_intersect) is now async and accepts a
db session as its first argument.  Return shape is identical to the old
implementation so engine.py is unchanged apart from awaiting the call.
"""

from sqlalchemy.ext.asyncio import AsyncSession
from field_report_processor.app.db import segments_intersecting_zone


async def load_and_intersect(db: AsyncSession, zone: dict | None) -> list[dict]:
    """
    Query road_segments that intersect or are near the impact zone polygon.

    Args:
        db:   async DB session (injected from the route handler).
        zone: GeoJSON geometry dict of the impact zone (Polygon/MultiPolygon).

    Returns:
        List of dicts with keys:
            segment_id, geometry, distance_m, overlap_ratio,
            intersects, road_properties
    """
    return await segments_intersecting_zone(db, zone)
