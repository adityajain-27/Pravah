"""
DB layer for field_report_processor.

Single module containing:
  - Async SQLAlchemy engine + session factory
  - FastAPI dependency `get_db`
  - All raw-SQL query/write functions (no ORM models — PostGIS geometry
    columns are handled via $queryRaw-style text() calls)

Enum mapping tables live here so the pipeline's internal labels
(LANDSLIDE, ROAD_BLOCKAGE …) can be cleanly converted to/from DB enums.
"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# ---------------------------------------------------------------------------
# Engine setup
# ---------------------------------------------------------------------------

try:
    from dotenv import load_dotenv
    _APP_DIR = os.path.dirname(os.path.abspath(__file__))
    _FRP_DIR = os.path.dirname(_APP_DIR)
    _AI_DIR = os.path.dirname(_FRP_DIR)
    for _d in (_APP_DIR, _FRP_DIR, _AI_DIR):
        load_dotenv(os.path.join(_d, ".env"))
    load_dotenv()
except ImportError:
    pass

_raw_url: str = os.environ.get("DATABASE_URL", "")
if _raw_url.startswith("postgres://"):
    _raw_url = _raw_url.replace("postgres://", "postgresql+asyncpg://", 1)
elif _raw_url.startswith("postgresql://"):
    _raw_url = _raw_url.replace("postgresql://", "postgresql+asyncpg://", 1)

engine = create_async_engine(_raw_url, echo=False, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db():
    """FastAPI dependency — yields an async DB session."""
    async with SessionLocal() as session:
        yield session


def _as_naive_utc(dt: datetime | None) -> datetime:
    """
    captured_at is `timestamp without time zone` (naive, stored as UTC).
    asyncpg refuses to compare/bind an aware datetime against it, so
    every write/comparison against that column must go through this.
    """
    dt = dt or datetime.now(timezone.utc)
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


# ---------------------------------------------------------------------------
# Enum translation tables
# ---------------------------------------------------------------------------

# Pipeline incident labels → DB DisruptionOrReportType enum values
INCIDENT_TO_DB: dict[str, str] = {
    "LANDSLIDE":          "landslide",
    "FLOOD":              "flood",
    "ROAD_DAMAGE":        "road_damage",
    "ROAD_BLOCKAGE":      "road_blockage",
    "BRIDGE_DAMAGE":      "bridge_damage",
    "TRAFFIC_DISRUPTION": "traffic_disruption",
    "OTHER":              "other",
}

# DB DisruptionOrReportType → pipeline incident label
DB_TO_INCIDENT: dict[str, str] = {v: k for k, v in INCIDENT_TO_DB.items()}
# legacy 'congestion' value (before enum extension)
DB_TO_INCIDENT["congestion"] = "TRAFFIC_DISRUPTION"

# Pipeline severity labels → DB Severity enum values
SEVERITY_TO_DB: dict[str, str] = {
    "LOW":      "low",
    "MODERATE": "medium",
    "HIGH":     "high",
    "CRITICAL": "critical",
    "UNKNOWN":  "unknown",
}

# Pipeline segment impact classification → DB SegmentStatus enum values
# 'NONE' is not written — existing state is left alone.
IMPACT_TO_SEGMENT_STATUS: dict[str, str | None] = {
    "DIRECT":     "impassable",
    "SECONDARY":  "heavy_avoid",
    "MONITORING": "soft_avoid",
    "NONE":       None,
}


# ---------------------------------------------------------------------------
# Query: nearby historical field reports
# ---------------------------------------------------------------------------

async def nearby_reports(
    db: AsyncSession,
    lat: float,
    lon: float,
    since: datetime,
    radius_m: float,
    exclude_report_id: str,
) -> list[dict]:
    """
    Return field_reports within radius_m metres of (lat, lon) captured after
    `since`.  Excludes the report with client_report_id = exclude_report_id.
    Returns plain dicts with keys that fusion.py expects.
    """
    sql = text("""
        SELECT
            client_report_id::text           AS report_id,
            type::text                       AS type,
            severity::text                   AS severity,
            incident_type,
            captured_at,
            ST_Y(geom)                       AS latitude,
            ST_X(geom)                       AS longitude
        FROM field_reports
        WHERE geom IS NOT NULL
          AND captured_at >= :since
          AND client_report_id::text != :exclude_id
          -- Cheap bounding-box pre-filter in geometry space — uses the
          -- GiST index on geom to eliminate most rows before the
          -- expensive, index-blind geography distance check below.
          AND geom && ST_Expand(
                ST_MakePoint(:lon, :lat)::geometry,
                :radius_deg
              )
          AND ST_DWithin(
                geom::geography,
                ST_MakePoint(:lon, :lat)::geography,
                :radius_m
              )
        ORDER BY captured_at DESC
        LIMIT 200
    """)
    # ST_Expand's bbox is in plain degrees, not metres — radius_m / ~111_320
    # (metres per degree of latitude) gives a slightly generous box; the
    # exact ST_DWithin check above still enforces the real metre radius.
    radius_deg = radius_m / 111_320
    result = await db.execute(sql, {
        "lat": lat,
        "lon": lon,
        "since": since,
        "radius_m": radius_m,
        "radius_deg": radius_deg,
        "exclude_id": exclude_report_id,
    })
    rows = result.mappings().all()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------------------
# Query: road segments intersecting an impact zone
# ---------------------------------------------------------------------------

async def segments_intersecting_zone(
    db: AsyncSession,
    zone_geojson: dict | None,
    search_radius_m: float = 5_000,
) -> list[dict]:
    """
    Find road_segments that either intersect the impact zone polygon or lie
    within search_radius_m of its boundary.

    Returns the same dict shape as the old segment_intersection.load_and_intersect()
    so downstream engine.py code is unchanged.
    """
    if not zone_geojson:
        return []

    zone_json_str = json.dumps(zone_geojson)

    sql = text("""
        WITH zone AS (
            SELECT ST_GeomFromGeoJSON(:zone_json) AS geom
        ),
        nearby AS (
            SELECT
                rs.segment_id,
                rs.name,
                rs.highway,
                rs.surface,
                rs.length_m,
                rs.max_height_m,
                rs.max_weight_t,
                rs.bridge_load_rating_t,
                rs.gsi_susceptibility,
                rs.osm_way_id,
                rs.geom
            FROM road_segments rs, zone
            WHERE rs.geom IS NOT NULL
              -- Cheap bounding-box pre-filter in geometry space — uses the
              -- GiST index on rs.geom to eliminate most rows before the
              -- expensive, index-blind geography distance check below.
              AND rs.geom && ST_Expand(zone.geom, :radius_deg)
              AND ST_DWithin(
                    rs.geom::geography,
                    zone.geom::geography,
                    :radius_m
                  )
        )
        SELECT
            n.segment_id::text                           AS segment_id,
            ST_AsGeoJSON(n.geom)::text                   AS geometry_json,
            ST_Distance(n.geom::geography,
                        z.geom::geography)               AS distance_m,
            CASE
                WHEN ST_Length(n.geom::geography) > 0
                THEN ST_Length(
                         ST_Intersection(n.geom, z.geom)::geography
                     ) / ST_Length(n.geom::geography)
                ELSE 0
            END                                          AS overlap_ratio,
            ST_Intersects(n.geom, z.geom)                AS intersects,
            n.name,
            n.highway,
            n.surface,
            n.length_m::float,
            n.max_height_m::float,
            n.max_weight_t::float,
            n.bridge_load_rating_t::float,
            n.gsi_susceptibility::float,
            n.osm_way_id::text                           AS osm_way_id
        FROM nearby n, zone z
    """)

    # ST_Expand's bbox is in plain degrees, not metres — search_radius_m /
    # ~111_320 (metres per degree of latitude) gives a slightly generous
    # box; the exact ST_DWithin check above still enforces the real
    # metre radius.
    radius_deg = search_radius_m / 111_320
    result = await db.execute(sql, {
        "zone_json": zone_json_str,
        "radius_m": search_radius_m,
        "radius_deg": radius_deg,
    })
    rows = result.mappings().all()

    output = []
    for r in rows:
        output.append({
            "segment_id":     r["segment_id"],
            "geometry":       json.loads(r["geometry_json"]),
            "distance_m":     float(r["distance_m"] or 0),
            "overlap_ratio":  float(r["overlap_ratio"] or 0),
            "intersects":     bool(r["intersects"]),
            "road_properties": {
                "segment_id":           r["segment_id"],
                "name":                 r["name"],
                "highway":              r["highway"],
                "surface":              r["surface"],
                "length_m":             r["length_m"],
                "max_height_m":         r["max_height_m"],
                "max_weight_t":         r["max_weight_t"],
                "bridge_load_rating_t": r["bridge_load_rating_t"],
                "gsi_susceptibility":   r["gsi_susceptibility"],
                "osm_way_id":           r["osm_way_id"],
            },
        })
    return output


# ---------------------------------------------------------------------------
# Write: save field report after pipeline processing
# ---------------------------------------------------------------------------

async def save_field_report(
    db: AsyncSession,
    report: Any,
    multi: dict,
) -> None:
    """
    Insert (or update) a field_report row.
    Called after multimodal step so type/severity/incident_type are known.
    """
    incident_label: str = multi["incident"].get("final_incident", "OTHER")
    severity_label: str = multi["severity"].get("severity", "UNKNOWN")

    db_type     = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")

    # Build photo_keys from image references
    photo_keys: list[str] = []
    if report.image_path:
        photo_keys.append(report.image_path)
    if report.image_url:
        photo_keys.append(report.image_url)

    geom_expr = (
        "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)"
        if report.latitude is not None
        else "NULL::geometry"
    )

    client_report_id = report.metadata.get("client_report_id", report.report_id)

    sql = text(f"""
        INSERT INTO field_reports
            (client_report_id, type, severity, incident_type,
             geom, gps_accuracy_m, captured_at, status, photo_keys)
        VALUES
            (:client_report_id,
             :type ::"DisruptionOrReportType",
             :severity ::"Severity",
             :incident_type,
             {geom_expr},
             :gps_accuracy_m,
             :captured_at,
             'pending'::"FieldReportStatus",
             :photo_keys)
        ON CONFLICT (client_report_id) DO UPDATE SET
            type          = EXCLUDED.type,
            severity      = EXCLUDED.severity,
            incident_type = EXCLUDED.incident_type
    """)

    params: dict = {
        "client_report_id": client_report_id,
        "type":             db_type,
        "severity":         db_severity,
        "incident_type":    incident_label,
        "gps_accuracy_m":   report.gps_accuracy_meters,
        "captured_at":      _as_naive_utc(report.timestamp),
        "photo_keys":       photo_keys,
    }
    if report.latitude is not None:
        params["lon"] = report.longitude
        params["lat"] = report.latitude

    await db.execute(sql, params)
    await db.commit()


# ---------------------------------------------------------------------------
# Write: upsert segment_state rows
# ---------------------------------------------------------------------------

async def upsert_segment_states(db: AsyncSession, segments: list[dict]) -> None:
    """
    Upsert segment_state for every segment the pipeline classified
    (NONE segments are skipped — existing state is preserved).

    A single set-based statement via unnest() — a real impact zone can
    intersect thousands of segments (5km search radius over a dense road
    network), and one round-trip per row was taking minutes over a
    tunneled DB connection instead of well under a second.
    """
    segment_ids: list[int] = []
    statuses: list[str] = []
    confidences: list[float] = []

    for seg in segments:
        db_status = IMPACT_TO_SEGMENT_STATUS.get(seg.get("impact_type", "NONE"))
        if db_status is None:
            continue  # NONE → leave existing state untouched

        segment_ids.append(int(seg["segment_id"]))
        statuses.append(db_status)
        confidences.append(float(seg.get("confidence", 0)))

    if not segment_ids:
        return

    sql = text("""
        INSERT INTO segment_state (segment_id, status, confidence, updated_at)
        SELECT
            s.segment_id,
            s.status ::"SegmentStatus",
            s.confidence,
            now()
        FROM unnest(
            (:segment_ids) ::bigint[],
            (:statuses)    ::text[],
            (:confidences) ::float8[]
        ) AS s(segment_id, status, confidence)
        ON CONFLICT (segment_id) DO UPDATE SET
            status     = EXCLUDED.status,
            confidence = EXCLUDED.confidence,
            updated_at = now()
    """)
    await db.execute(sql, {
        "segment_ids": segment_ids,
        "statuses":    statuses,
        "confidences": confidences,
    })

    await db.commit()


# ---------------------------------------------------------------------------
# Write: create disruption record
# ---------------------------------------------------------------------------

async def save_disruption(
    db: AsyncSession,
    report: Any,
    multi: dict,
    zone: dict,
    segment_ids: list[str],
) -> int | None:
    """
    Insert a disruption row and link it to the field_report via
    disruption_evidence.  Returns the new disruption_id.
    """
    incident_label: str = multi["incident"].get("final_incident", "OTHER")
    severity_label: str = multi["severity"].get("severity", "UNKNOWN")

    db_type     = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")
    confidence  = float(zone.get("confidence", 0))
    validation_confidence = float(multi.get("validation", {}).get("score", 0))
    zone_geom   = zone.get("geometry")

    # Build confidence_breakdown for the existing JSONB column on disruptions
    confidence_breakdown = {
        "multimodal_confidence": multi["incident"].get("final_confidence", 0),
        "zone_confidence":       confidence,
        "severity":              severity_label,
        "incident":              incident_label,
        "validation":            multi.get("validation", {}),
    }

    affected_ids = [int(s) for s in segment_ids if str(s).lstrip("-").isdigit()]

    geom_expr = (
        "ST_GeomFromGeoJSON(:zone_geom_json)"
        if zone_geom
        else "NULL::geometry"
    )

    source_ref = f"field_report:{report.report_id}"
    existing = await db.execute(text("""
        SELECT disruption_id FROM disruptions WHERE source_ref = :source_ref LIMIT 1
    """), {"source_ref": source_ref})
    existing_row = existing.fetchone()

    sql = text(f"""
        INSERT INTO disruptions
            (type, severity, status, geom, confidence,
             confidence_breakdown, affected_segment_ids, source_ref, started_at)
        VALUES
            (:type ::"DisruptionOrReportType",
             :severity ::"Severity",
             'active'::"DisruptionStatus",
             {geom_expr},
             :confidence,
             :confidence_breakdown ::jsonb,
             :affected_segment_ids,
             :source_ref,
             :started_at)
        RETURNING disruption_id
    """)

    params: dict = {
        "type":                 db_type,
        "severity":             db_severity,
        "confidence":           confidence,
        "confidence_breakdown": json.dumps(confidence_breakdown),
        "affected_segment_ids": affected_ids,
        "source_ref":           source_ref,
        "started_at":           _as_naive_utc(report.timestamp),
    }
    if zone_geom:
        params["zone_geom_json"] = json.dumps(zone_geom)

    if existing_row:
        disruption_id = existing_row[0]
        await db.execute(text("""
            UPDATE disruptions
               SET type = :type ::"DisruptionOrReportType",
                   severity = :severity ::"Severity",
                   confidence = :confidence,
                   confidence_breakdown = :confidence_breakdown ::jsonb,
                   affected_segment_ids = :affected_segment_ids,
                   started_at = :started_at
             WHERE disruption_id = :disruption_id
        """), {**params, "disruption_id": disruption_id})
    else:
        result = await db.execute(sql, params)
        row = result.fetchone()
        disruption_id: int | None = row[0] if row else None

    # Link to the field_report via disruption_evidence. A retried report
    # updates the canonical disruption but does not duplicate its evidence.
    if disruption_id:
        evidence_exists = await db.execute(text("""
            SELECT evidence_id FROM disruption_evidence
             WHERE disruption_id = :disruption_id
               AND source_type = 'field_report'::"EvidenceSourceType"
               AND captured_at = :captured_at
             LIMIT 1
        """), {"disruption_id": disruption_id, "captured_at": _as_naive_utc(report.timestamp)})
        ev_sql = text("""
            INSERT INTO disruption_evidence
                (disruption_id, source_type, supports, weight, captured_at)
            VALUES
                (:disruption_id,
                 'field_report'::"EvidenceSourceType",
                 true,
                 :weight,
                 :captured_at)
        """)
        if not evidence_exists.fetchone():
            await db.execute(ev_sql, {
                "disruption_id": disruption_id,
                "weight":        validation_confidence,
                "captured_at":   _as_naive_utc(report.timestamp),
            })

    await db.commit()
    return disruption_id


# ---------------------------------------------------------------------------
# Query: fetch a single processed field report for GET endpoints
# ---------------------------------------------------------------------------

async def get_field_report(
    db: AsyncSession,
    client_report_id: str,
) -> dict | None:
    """Return a field_report row as a dict, or None if not found."""
    sql = text("""
        SELECT
            report_id,
            client_report_id::text,
            type::text,
            severity::text,
            incident_type,
            gps_accuracy_m::float,
            captured_at,
            status::text,
            photo_keys,
            ST_Y(geom) AS latitude,
            ST_X(geom) AS longitude,
            snapped_segment_id,
            created_at
        FROM field_reports
        WHERE client_report_id::text = :id
        LIMIT 1
    """)
    result = await db.execute(sql, {"id": client_report_id})
    row = result.mappings().fetchone()
    return dict(row) if row else None
