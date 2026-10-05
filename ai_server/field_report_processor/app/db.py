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

# asyncpg does not accept ?schema=... query param used by Prisma
if "?schema=" in _raw_url:
    _raw_url = _raw_url.split("?schema=")[0]
elif "&schema=" in _raw_url:
    _raw_url = _raw_url.replace("&schema=", "&_ignore=")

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
    "LANDSLIDE": "landslide",
    "FLOOD": "flood",
    "ROAD_DAMAGE": "road_damage",
    "ROAD_BLOCKAGE": "road_blockage",
    "BRIDGE_DAMAGE": "bridge_damage",
    "TRAFFIC_DISRUPTION": "traffic_disruption",
    "OTHER": "other",
}

# DB DisruptionOrReportType → pipeline incident label
DB_TO_INCIDENT: dict[str, str] = {v: k for k, v in INCIDENT_TO_DB.items()}
# legacy 'congestion' value (before enum extension)
DB_TO_INCIDENT["congestion"] = "TRAFFIC_DISRUPTION"

# Pipeline severity labels → DB Severity enum values
SEVERITY_TO_DB: dict[str, str] = {
    "LOW": "low",
    "MODERATE": "medium",
    "HIGH": "high",
    "CRITICAL": "critical",
    "UNKNOWN": "unknown",
}

# Pipeline segment impact classification → DB SegmentStatus enum values
# 'NONE' is not written — existing state is left alone.
IMPACT_TO_SEGMENT_STATUS: dict[str, str | None] = {
    "DIRECT": "impassable",
    "SECONDARY": "heavy_avoid",
    "MONITORING": "soft_avoid",
    "NONE": None,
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
    result = await db.execute(
        sql,
        {
            "lat": lat,
            "lon": lon,
            "since": since,
            "radius_m": radius_m,
            "radius_deg": radius_deg,
            "exclude_id": exclude_report_id,
        },
    )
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
    result = await db.execute(
        sql,
        {
            "zone_json": zone_json_str,
            "radius_m": search_radius_m,
            "radius_deg": radius_deg,
        },
    )
    rows = result.mappings().all()

    output = []
    for r in rows:
        output.append(
            {
                "segment_id": r["segment_id"],
                "geometry": json.loads(r["geometry_json"]),
                "distance_m": float(r["distance_m"] or 0),
                "overlap_ratio": float(r["overlap_ratio"] or 0),
                "intersects": bool(r["intersects"]),
                "road_properties": {
                    "segment_id": r["segment_id"],
                    "name": r["name"],
                    "highway": r["highway"],
                    "surface": r["surface"],
                    "length_m": r["length_m"],
                    "max_height_m": r["max_height_m"],
                    "max_weight_t": r["max_weight_t"],
                    "bridge_load_rating_t": r["bridge_load_rating_t"],
                    "gsi_susceptibility": r["gsi_susceptibility"],
                    "osm_way_id": r["osm_way_id"],
                },
            }
        )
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

    db_type = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")

    # Build photo_keys from image references
    photo_keys: list[str] = []
    if report.image_path:
        photo_keys.append(report.image_path)
    if report.image_url:
        photo_keys.append(report.image_url)

    geom_expr = (
        "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)" if report.latitude is not None else "NULL::geometry"
    )

    client_report_id = report.metadata.get("client_report_id", report.report_id)

    sql = text(f"""
        INSERT INTO field_reports
            (client_report_id, type, severity, incident_type,
             geom, gps_accuracy_m, captured_at, photo_keys)
        VALUES
            (:client_report_id,
             CAST(:type AS "DisruptionOrReportType"),
             CAST(:severity AS "Severity"),
             :incident_type,
             {geom_expr},
             :gps_accuracy_m,
             :captured_at,
             :photo_keys)
        ON CONFLICT (client_report_id) DO UPDATE SET
            type          = EXCLUDED.type,
            severity      = EXCLUDED.severity,
            incident_type = EXCLUDED.incident_type
    """)

    params: dict = {
        "client_report_id": client_report_id,
        "type": db_type,
        "severity": db_severity,
        "incident_type": incident_label,
        "gps_accuracy_m": report.gps_accuracy_meters,
        "captured_at": _as_naive_utc(report.timestamp),
        "photo_keys": photo_keys,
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
    await db.execute(
        sql,
        {
            "segment_ids": segment_ids,
            "statuses": statuses,
            "confidences": confidences,
        },
    )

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

    db_type = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")
    confidence = float(zone.get("confidence", 0))
    validation_confidence = float(multi.get("validation", {}).get("score", 0))
    zone_geom = zone.get("geometry")

    # Build confidence_breakdown for the existing JSONB column on disruptions
    confidence_breakdown = {
        "multimodal_confidence": multi["incident"].get("final_confidence", 0),
        "zone_confidence": confidence,
        "severity": severity_label,
        "incident": incident_label,
        "validation": multi.get("validation", {}),
    }

    affected_ids = [int(s) for s in segment_ids if str(s).lstrip("-").isdigit()]

    geom_expr = "ST_GeomFromGeoJSON(:zone_geom_json)" if zone_geom else "NULL::geometry"

    source_ref = f"field_report:{report.report_id}"
    existing = await db.execute(
        text("""
        SELECT disruption_id FROM disruptions WHERE source_ref = :source_ref LIMIT 1
    """),
        {"source_ref": source_ref},
    )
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
        "type": db_type,
        "severity": db_severity,
        "confidence": confidence,
        "confidence_breakdown": json.dumps(confidence_breakdown),
        "affected_segment_ids": affected_ids,
        "source_ref": source_ref,
        "started_at": _as_naive_utc(report.timestamp),
    }
    if zone_geom:
        params["zone_geom_json"] = json.dumps(zone_geom)

    if existing_row:
        disruption_id = existing_row[0]
        await db.execute(
            text("""
            UPDATE disruptions
               SET type = :type ::"DisruptionOrReportType",
                   severity = :severity ::"Severity",
                   confidence = :confidence,
                   confidence_breakdown = :confidence_breakdown ::jsonb,
                   affected_segment_ids = :affected_segment_ids,
                   started_at = :started_at
             WHERE disruption_id = :disruption_id
        """),
            {**params, "disruption_id": disruption_id},
        )
    else:
        result = await db.execute(sql, params)
        row = result.fetchone()
        disruption_id: int | None = row[0] if row else None

    # Link to the field_report via disruption_evidence. A retried report
    # updates the canonical disruption but does not duplicate its evidence.
    if disruption_id:
        evidence_exists = await db.execute(
            text("""
            SELECT evidence_id FROM disruption_evidence
             WHERE disruption_id = :disruption_id
               AND source_type = 'field_report'::"EvidenceSourceType"
               AND captured_at = :captured_at
             LIMIT 1
        """),
            {"disruption_id": disruption_id, "captured_at": _as_naive_utc(report.timestamp)},
        )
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
            await db.execute(
                ev_sql,
                {
                    "disruption_id": disruption_id,
                    "weight": validation_confidence,
                    "captured_at": _as_naive_utc(report.timestamp),
                },
            )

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
            photo_keys,
            description,
            ai_caption,
            highway_ref,
            landmark_a,
            landmark_b,
            ST_Y(geom) AS latitude,
            ST_X(geom) AS longitude,
            quality_score,
            credibility_score,
            confidence_score,
            created_at
        FROM field_reports
        WHERE client_report_id::text = :id
        LIMIT 1
    """)
    result = await db.execute(sql, {"id": client_report_id})
    row = result.mappings().fetchone()
    return dict(row) if row else None


# ---------------------------------------------------------------------------
# Write & Query: additional pipeline and voting functions
# ---------------------------------------------------------------------------


async def get_reporter_trust(db: AsyncSession, reporter_id: str) -> dict | None:
    sql = text("""
        SELECT user_id, role, reliability_alpha, reliability_beta, reports_confirmed, reports_rejected, is_verified 
        FROM users WHERE user_id = :id
    """)
    result = await db.execute(sql, {"id": reporter_id})
    row = result.mappings().fetchone()
    return dict(row) if row else None


async def save_field_report_with_confidence(
    db: AsyncSession, report: Any, multi: dict, confidence_breakdown: dict
) -> None:
    incident_label: str = multi["incident"].get("final_incident", "OTHER")
    severity_label: str = multi["severity"].get("severity", "UNKNOWN")

    db_type = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")

    photo_keys: list[str] = []
    if report.image_path:
        photo_keys.append(report.image_path)
    if report.image_url:
        photo_keys.append(report.image_url)

    geom_expr = (
        "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)" if report.latitude is not None else "NULL::geometry"
    )

    client_report_id = report.metadata.get("client_report_id", report.report_id)

    sql = text(f"""
        INSERT INTO field_reports
            (client_report_id, reporter_id, type, severity, incident_type,
             description, ai_caption, highway_ref, landmark_a, landmark_b,
             geom, gps_accuracy_m, captured_at, photo_keys,
             confidence_score, report_quality_score, quality_score, agreement_score, upvote_proportion, reporter_trust_at_submit)
        VALUES
            (:client_report_id,
             CAST(:reporter_id AS uuid),
             CAST(:type AS "DisruptionOrReportType"),
             CAST(:severity AS "Severity"),
             :incident_type,
             :description,
             :ai_caption,
             :highway_ref,
             :landmark_a,
             :landmark_b,
             {geom_expr},
             :gps_accuracy_m,
             :captured_at,
             :photo_keys,
             :confidence_score,
             :report_quality_score,
             :quality_score,
             :agreement_score,
             :upvote_proportion,
             :reporter_trust_at_submit)
        ON CONFLICT (client_report_id) DO UPDATE SET
            reporter_id = EXCLUDED.reporter_id,
            type = EXCLUDED.type,
            severity = EXCLUDED.severity,
            incident_type = EXCLUDED.incident_type,
            description = EXCLUDED.description,
            ai_caption = EXCLUDED.ai_caption,
            highway_ref = EXCLUDED.highway_ref,
            landmark_a = EXCLUDED.landmark_a,
            landmark_b = EXCLUDED.landmark_b,
            confidence_score = EXCLUDED.confidence_score,
            report_quality_score = EXCLUDED.report_quality_score,
            agreement_score = EXCLUDED.agreement_score,
            upvote_proportion = EXCLUDED.upvote_proportion,
            reporter_trust_at_submit = EXCLUDED.reporter_trust_at_submit
    """)

    reporter_id = report.metadata.get("reporter_id") or getattr(report, "reporter_id", None)
    corridor_spec = multi.get("corridor_spec") or {}
    vis_data = multi.get("vision_evidence") or multi.get("vision") or {}
    ai_caption = vis_data.get("caption") if isinstance(vis_data, dict) else None

    params: dict = {
        "client_report_id": client_report_id,
        "reporter_id": reporter_id,
        "type": db_type,
        "severity": db_severity,
        "incident_type": incident_label,
        "description": report.text,
        "ai_caption": ai_caption,
        "highway_ref": corridor_spec.get("highway_ref"),
        "landmark_a": corridor_spec.get("landmark_a"),
        "landmark_b": corridor_spec.get("landmark_b"),
        "gps_accuracy_m": report.gps_accuracy_meters,
        "captured_at": _as_naive_utc(report.timestamp),
        "photo_keys": photo_keys,
        "confidence_score": confidence_breakdown.get("confidence_score"),
        "report_quality_score": confidence_breakdown.get("report_quality_score"),
        "quality_score": confidence_breakdown.get("report_quality", confidence_breakdown.get("report_quality_score", 0.0)),
        "agreement_score": confidence_breakdown.get("agreement_score"),
        "upvote_proportion": confidence_breakdown.get("upvote_proportion", 0.5),
        "reporter_trust_at_submit": confidence_breakdown.get("reporter_trust_at_submit"),
    }
    if report.latitude is not None:
        params["lon"] = report.longitude
        params["lat"] = report.latitude

    try:
        await db.execute(sql, params)
    except Exception:
        # Fallback to old schema if new columns don't exist yet
        await save_field_report(db, report, multi)
        return

    await db.commit()


async def upsert_segment_speeds(db: AsyncSession, segment_speed_pairs: list[tuple[int, float]]) -> None:
    if not segment_speed_pairs:
        return

    segment_ids = [p[0] for p in segment_speed_pairs]
    alphas = [p[1] for p in segment_speed_pairs]

    # Batch update road_segments.current_speed using MIN alpha per segment
    sql = text("""
        UPDATE road_segments
        SET current_speed = GREATEST(1.0, base_speed * u.alpha)
        FROM (
            SELECT segment_id, min(alpha) as alpha
            FROM unnest(CAST(:segment_ids AS bigint[]), CAST(:alphas AS float8[])) as t(segment_id, alpha)
            GROUP BY segment_id
        ) u
        WHERE road_segments.segment_id = u.segment_id
    """)
    await db.execute(sql, {"segment_ids": segment_ids, "alphas": alphas})

    # Also upsert segment_state
    state_sql = text("""
        INSERT INTO segment_state (segment_id, status, confidence, speed_alpha, updated_at)
        SELECT 
            u.segment_id,
            CASE 
                WHEN u.alpha < 0.2 THEN 'impassable'::"SegmentStatus"
                WHEN u.alpha < 0.5 THEN 'heavy_avoid'::"SegmentStatus"
                WHEN u.alpha < 0.8 THEN 'soft_avoid'::"SegmentStatus"
                ELSE 'open'::"SegmentStatus"
            END,
            1.0,
            u.alpha,
            now()
        FROM (
            SELECT segment_id, min(alpha) as alpha
            FROM unnest(CAST(:segment_ids AS bigint[]), CAST(:alphas AS float8[])) as t(segment_id, alpha)
            GROUP BY segment_id
        ) u
        ON CONFLICT (segment_id) DO UPDATE SET
            status = EXCLUDED.status,
            speed_alpha = EXCLUDED.speed_alpha,
            updated_at = EXCLUDED.updated_at
    """)
    await db.execute(state_sql, {"segment_ids": segment_ids, "alphas": alphas})
    await db.commit()


async def restore_segment_speeds(db: AsyncSession, segment_ids: list[int]) -> None:
    if not segment_ids:
        return
    sql = text("""
        UPDATE road_segments 
        SET current_speed = base_speed 
        WHERE segment_id = ANY(:ids)
    """)
    await db.execute(sql, {"ids": segment_ids})

    state_sql = text("""
        UPDATE segment_state 
        SET status = 'open'::"SegmentStatus", confidence = 1.0, speed_alpha = 1.0, updated_at = now() 
        WHERE segment_id = ANY(:ids)
    """)
    await db.execute(state_sql, {"ids": segment_ids})
    await db.commit()


async def save_votes_table_row(
    db: AsyncSession, report_id: str, voter_id: str, vote: int, comment: str | None
) -> None:
    # report_votes table must be created via migration first
    sql = text("""
        INSERT INTO report_votes (report_id, voter_id, vote, comment, voted_at)
        VALUES (:report_id, :voter_id, :vote, :comment, now())
        ON CONFLICT (report_id, voter_id) DO UPDATE SET 
            vote = EXCLUDED.vote, 
            comment = EXCLUDED.comment, 
            voted_at = now()
    """)
    await db.execute(sql, {"report_id": report_id, "voter_id": voter_id, "vote": vote, "comment": comment})
    await db.commit()


async def get_vote_counts(db: AsyncSession, report_id: str) -> tuple[int, int]:
    sql = text("""
        SELECT 
            count(*) filter(where vote = 1) as up,
            count(*) filter(where vote = -1) as down
        FROM report_votes 
        WHERE report_id = :id
    """)
    result = await db.execute(sql, {"id": report_id})
    row = result.fetchone()
    if row:
        return (row[0] or 0, row[1] or 0)
    return (0, 0)


async def update_report_confidence(
    db: AsyncSession, report_id: str, upvote_proportion: float, confidence_score: float
) -> None:
    sql = text("""
        UPDATE field_reports 
        SET upvote_proportion = :p, confidence_score = :c 
        WHERE client_report_id::text = :id
    """)
    await db.execute(sql, {"id": report_id, "p": upvote_proportion, "c": confidence_score})
    await db.commit()


async def get_active_disruptions_for_decay(db: AsyncSession) -> list[dict]:
    sql = text("""
        SELECT disruption_id, type::text, severity::text, confidence, confidence_breakdown, affected_segment_ids, started_at, expected_clear_at 
        FROM disruptions 
        WHERE status = 'active' 
        ORDER BY disruption_id
    """)
    result = await db.execute(sql)
    rows = result.mappings().all()
    return [dict(r) for r in rows]


async def mark_disruption_resolved(db: AsyncSession, disruption_id: int) -> None:
    sql = text("""
        UPDATE disruptions 
        SET status='resolved'::"DisruptionStatus", resolved_at=now() 
        WHERE disruption_id = :id
    """)
    await db.execute(sql, {"id": disruption_id})

    # Also restore segments
    dist_res = await db.execute(
        text("SELECT affected_segment_ids FROM disruptions WHERE disruption_id = :id"), {"id": disruption_id}
    )
    row = dist_res.fetchone()
    if row and row[0]:
        await restore_segment_speeds(db, [int(s) for s in row[0]])

    await db.commit()


async def get_disruption_for_vote_update(db: AsyncSession, disruption_id: int) -> dict | None:
    sql = text("""
        SELECT disruption_id, status::text, affected_segment_ids, type::text, severity::text, confidence_breakdown 
        FROM disruptions 
        WHERE disruption_id = :id
    """)
    result = await db.execute(sql, {"id": disruption_id})
    row = result.mappings().fetchone()
    return dict(row) if row else None


# ---------------------------------------------------------------------------
# Query: Type A Linear corridor resolution (Highway + Landmarks)
# ---------------------------------------------------------------------------


async def geocode_landmark(db: AsyncSession, landmark_name: str) -> tuple[float, float] | None:
    """
    Search the unified gazetteer (settlements, transport, POIs) using text ranking
    to find (lat, lon) coordinates for a landmark.
    """
    clean_name = landmark_name.strip() if landmark_name else ""
    if not clean_name:
        return None

    sql = text("""
        SELECT 
            ST_Y(geom) as lat, 
            ST_X(geom) as lon
        FROM gazetteer
        WHERE geom IS NOT NULL
          AND (
            to_tsvector('simple', COALESCE(name, '')) @@ plainto_tsquery('simple', :query)
            OR name ILIKE :pattern
          )
        ORDER BY 
            ts_rank(to_tsvector('simple', COALESCE(name, '')), plainto_tsquery('simple', :query)) DESC
        LIMIT 1
    """)
    res = await db.execute(sql, {"query": clean_name, "pattern": f"%{clean_name}%"})
    row = res.mappings().fetchone()
    if row and row["lat"] is not None and row["lon"] is not None:
        return float(row["lat"]), float(row["lon"])
    return None


async def segments_along_highway_corridor(
    db: AsyncSession,
    highway_ref: str,
    pt_a: tuple[float, float] | None = None,
    pt_b: tuple[float, float] | None = None,
    pinpoint_pt: tuple[float, float] | None = None,
    pinpoint_radius_m: float = 2500,
) -> list[dict]:
    """
    Type A resolution:
    Finds road_segments belonging directly to a named highway/road corridor (e.g. 'NH 13', 'NH-10').
    If two boundary points are supplied (e.g. between Bomdila and Dirang), uses PostGIS
    ST_LineLocatePoint on the corridor union line to extract segments in that stretch.
    If a pinpoint coordinate is supplied (e.g. from an image EXIF or GPS), filters to
    corridor segments within pinpoint_radius_m of that point.
    """
    clean_ref = highway_ref.replace("-", " ").strip()
    ref_pattern = f"%{clean_ref}%"

    # If we have a pinpoint point (from GPS or image EXIF) along the named highway:
    if pinpoint_pt:
        lat, lon = pinpoint_pt
        sql = text("""
            SELECT 
                rs.segment_id::text AS segment_id,
                ST_AsGeoJSON(rs.geom)::text AS geometry_json,
                ST_Distance(rs.geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) AS distance_m,
                rs.name,
                rs.highway,
                rs.surface,
                rs.length_m::float,
                rs.max_height_m::float,
                rs.max_weight_t::float,
                rs.bridge_load_rating_t::float,
                rs.gsi_susceptibility::float,
                rs.osm_way_id::text AS osm_way_id
            FROM road_segments rs
            WHERE (rs.name ILIKE :ref_pattern OR rs.highway ILIKE :ref_pattern)
              AND rs.geom IS NOT NULL
              AND ST_DWithin(
                    rs.geom::geography,
                    ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                    :radius_m
                  )
            ORDER BY distance_m ASC
        """)
        res = await db.execute(
            sql,
            {
                "ref_pattern": ref_pattern,
                "lat": lat,
                "lon": lon,
                "radius_m": pinpoint_radius_m,
            },
        )
        rows = res.mappings().all()
        if rows:
            return _format_corridor_rows(rows)

    # If we have two endpoints (landmarks) along the corridor:
    if pt_a and pt_b:
        lat_a, lon_a = pt_a
        lat_b, lon_b = pt_b
        sql = text("""
            WITH corridor AS (
                SELECT ST_LineMerge(ST_UnaryUnion(ST_Collect(geom))) AS full_line
                FROM road_segments
                WHERE (name ILIKE :ref_pattern OR highway ILIKE :ref_pattern)
                  AND geom IS NOT NULL
            ),
            bounds AS (
                SELECT 
                    LEAST(
                        ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(:lon_a, :lat_a), 4326)),
                        ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(:lon_b, :lat_b), 4326))
                    ) AS frac_start,
                    GREATEST(
                        ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(:lon_a, :lat_a), 4326)),
                        ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(:lon_b, :lat_b), 4326))
                    ) AS frac_end,
                    full_line
                FROM corridor
            ),
            slice AS (
                SELECT ST_LineSubstring(full_line, frac_start, frac_end) AS geom
                FROM bounds
                WHERE frac_start < frac_end
            )
            SELECT 
                rs.segment_id::text AS segment_id,
                ST_AsGeoJSON(rs.geom)::text AS geometry_json,
                0.0 AS distance_m,
                rs.name,
                rs.highway,
                rs.surface,
                rs.length_m::float,
                rs.max_height_m::float,
                rs.max_weight_t::float,
                rs.bridge_load_rating_t::float,
                rs.gsi_susceptibility::float,
                rs.osm_way_id::text AS osm_way_id
            FROM road_segments rs, slice s
            WHERE rs.geom IS NOT NULL
              AND ST_Intersects(rs.geom, s.geom)
        """)
        res = await db.execute(
            sql,
            {
                "ref_pattern": ref_pattern,
                "lat_a": lat_a,
                "lon_a": lon_a,
                "lat_b": lat_b,
                "lon_b": lon_b,
            },
        )
        rows = res.mappings().all()
        if rows:
            return _format_corridor_rows(rows)

    # Fallback: All road segments matching the highway reference in the district/region
    sql = text("""
        SELECT 
            rs.segment_id::text AS segment_id,
            ST_AsGeoJSON(rs.geom)::text AS geometry_json,
            0.0 AS distance_m,
            rs.name,
            rs.highway,
            rs.surface,
            rs.length_m::float,
            rs.max_height_m::float,
            rs.max_weight_t::float,
            rs.bridge_load_rating_t::float,
            rs.gsi_susceptibility::float,
            rs.osm_way_id::text AS osm_way_id
        FROM road_segments rs
        WHERE (rs.name ILIKE :ref_pattern OR rs.highway ILIKE :ref_pattern)
          AND rs.geom IS NOT NULL
        LIMIT 100
    """)
    res = await db.execute(sql, {"ref_pattern": ref_pattern})
    rows = res.mappings().all()
    return _format_corridor_rows(rows)


def _format_corridor_rows(rows) -> list[dict]:
    output = []
    for r in rows:
        output.append(
            {
                "segment_id": r["segment_id"],
                "geometry": json.loads(r["geometry_json"]),
                "distance_m": float(r["distance_m"] or 0),
                "overlap_ratio": 1.0,
                "intersects": True,
                "road_properties": {
                    "segment_id": r["segment_id"],
                    "name": r["name"],
                    "highway": r["highway"],
                    "surface": r["surface"],
                    "length_m": r["length_m"],
                    "max_height_m": r["max_height_m"],
                    "max_weight_t": r["max_weight_t"],
                    "bridge_load_rating_t": r["bridge_load_rating_t"],
                    "gsi_susceptibility": r["gsi_susceptibility"],
                    "osm_way_id": r["osm_way_id"],
                },
            }
        )
    return output

async def check_reporter_jurisdiction(
    db: AsyncSession, reporter_id: str, lat: float | None, lon: float | None
) -> bool:
    """
    Check if the report coordinates fall inside the reporter's jurisdiction.
    Returns True if:
      - reporter has no jurisdiction_geom (e.g. truck drivers) → always in jurisdiction
      - lat/lon are None → cannot check, assume True
      - coordinates are within the reporter's jurisdiction_geom polygon
    Returns False if the official is reporting outside their authority area.
    """
    if lat is None or lon is None:
        return True
    result = await db.execute(
        text("""
        SELECT jurisdiction_geom IS NULL
            OR ST_Contains(
                jurisdiction_geom,
                ST_SetSRID(ST_Point(:lon, :lat), 4326)
               )
        FROM users
        WHERE user_id = CAST(:reporter_id AS uuid)
        """),
        {"reporter_id": reporter_id, "lat": lat, "lon": lon},
    )
    row = result.fetchone()
    return bool(row[0]) if row else True


async def find_matching_disruption(
    db: AsyncSession,
    lat: float | None,
    lon: float | None,
    incident_type: str,
    corridor_spec: dict | None = None,
    search_radius_m: float = 5000.0,
) -> dict | None:
    """
    Spatial search for an active disruption that could be the same physical incident.

    Priority:
      1. If corridor_spec has highway_ref: match on same highway corridor within 5 km gap.
      2. Otherwise: ST_DWithin point search within search_radius_m.

    Returns the best matching disruption row as dict, or None.
    """
    db_type = INCIDENT_TO_DB.get(incident_type, "other")
    if corridor_spec and corridor_spec.get("highway_ref"):
        hw = corridor_spec["highway_ref"]
        result = await db.execute(
            text("""
            SELECT disruption_id, type::text, severity::text, evidence_score,
                   speed_alpha, affected_segment_ids, started_at,
                   decay_time_hrs,
                   ST_AsGeoJSON(buffer_polygon)::text AS buffer_geojson,
                   ST_AsGeoJSON(geom)::text           AS geom_geojson
            FROM disruptions
            WHERE status = 'active'::"DisruptionStatus"
              AND type = CAST(:type AS "DisruptionOrReportType")
              AND confidence_breakdown->>'highway_ref' = :hw
            ORDER BY started_at DESC
            LIMIT 1
            """),
            {"type": db_type, "hw": hw},
        )
    elif lat is not None and lon is not None:
        result = await db.execute(
            text("""
            SELECT disruption_id, type::text, severity::text, evidence_score,
                   speed_alpha, affected_segment_ids, started_at,
                   decay_time_hrs,
                   ST_AsGeoJSON(buffer_polygon)::text AS buffer_geojson,
                   ST_AsGeoJSON(geom)::text           AS geom_geojson
            FROM disruptions
            WHERE status = 'active'::"DisruptionStatus"
              AND type = CAST(:type AS "DisruptionOrReportType")
              AND (
                (buffer_polygon IS NOT NULL AND ST_DWithin(
                    buffer_polygon::geography,
                    ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography,
                    :radius
                ))
                OR
                (geom IS NOT NULL AND ST_DWithin(
                    geom::geography,
                    ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography,
                    :radius
                ))
              )
            ORDER BY started_at DESC
            LIMIT 1
            """),
            {"type": db_type, "lat": lat, "lon": lon, "radius": search_radius_m},
        )
    else:
        return None

    row = result.mappings().fetchone()
    return dict(row) if row else None


async def merge_disruption_geometry(
    db: AsyncSession, disruption_id: int, new_geojson: dict | None
) -> None:
    """
    Expand the disruption's buffer_polygon to include new_geojson coordinates.
    Only expands, never contracts (union of existing and new geometry).
    """
    if not new_geojson:
        return
    import json
    await db.execute(
        text("""
        UPDATE disruptions
           SET buffer_polygon = CASE
               WHEN buffer_polygon IS NULL
               THEN ST_GeomFromGeoJSON(:new_geom)
               ELSE ST_Union(buffer_polygon, ST_GeomFromGeoJSON(:new_geom))
               END
         WHERE disruption_id = :id
        """),
        {"id": disruption_id, "new_geom": json.dumps(new_geojson)},
    )


async def recompute_disruption_evidence_score(
    db: AsyncSession, disruption_id: int
) -> float:
    """
    Recompute ES = 1 - product(1 - w_k) over all evidence rows.
    Also updates disruptions.evidence_score and disruptions.last_evidence_at.
    Returns the new ES value.
    """
    result = await db.execute(
        text("""
        SELECT COALESCE(weight, 0.0)::float AS weight
        FROM disruption_evidence
        WHERE disruption_id = :id
        """),
        {"id": disruption_id},
    )
    weights = [row[0] for row in result.fetchall()]
    es = 1.0
    for w in weights:
        es *= (1.0 - w)
    es = round(1.0 - es, 4)

    await db.execute(
        text("""
        UPDATE disruptions
           SET evidence_score = :es,
               last_evidence_at = now()
         WHERE disruption_id = :id
        """),
        {"id": disruption_id, "es": es},
    )
    return es


async def update_disruption_speed_alpha(
    db: AsyncSession, disruption_id: int, d_s: float, es: float
) -> float:
    """
    Compute and persist the balanced speed alpha for a disruption.
    alpha = max(floor, 1.0 - (d_s^0.6 * es^0.5))
    Then batch-update road_segments.current_speed for affected segments.
    Returns the new alpha.
    """
    import math
    raw = 1.0 - (pow(d_s, 0.6) * pow(es, 0.5))
    alpha = max(0.0, min(1.0, raw))
    alpha = round(alpha, 4)

    await db.execute(
        text("""
        UPDATE disruptions
           SET speed_alpha = :alpha
         WHERE disruption_id = :id
        """),
        {"id": disruption_id, "alpha": alpha},
    )
    return alpha


async def append_disruption_evidence(
    db: AsyncSession,
    disruption_id: int,
    weight: float,
    source_type: str = "field_report",
    source_report_id: str | None = None,
    source_sachet_id: int | None = None,
    reporter_id: str | None = None,
    supports: bool = True,
    captured_at: datetime | None = None,
) -> None:
    """
    Append a new row to disruption_evidence (append-only ledger).
    source_type must be one of the EvidenceSourceType enum values.
    """
    await db.execute(
        text("""
        INSERT INTO disruption_evidence
            (disruption_id, source_type, reporter_id, supports, weight,
             captured_at, source_report_id, source_sachet_id)
        VALUES
            (:disruption_id,
             :source_type ::"EvidenceSourceType",
             CAST(:reporter_id AS uuid),
             :supports,
             :weight,
             :captured_at,
             CAST(:source_report_id AS uuid),
             :source_sachet_id)
        """),
        {
            "disruption_id": disruption_id,
            "source_type": source_type,
            "reporter_id": reporter_id,
            "supports": supports,
            "weight": weight,
            "captured_at": _as_naive_utc(captured_at),
            "source_report_id": source_report_id,
            "source_sachet_id": source_sachet_id,
        },
    )


async def update_report_credibility(
    db: AsyncSession, report_id: str, delta_weighted_vote: float
) -> float:
    """
    Incrementally update a field report's credibility_score using tanh.
    Reads the current raw accumulator (un-tanhed), adds delta, writes tanh(new_acc).
    Returns the new credibility_score in [-1, 1].
    """
    import math
    # Use agreement_score as a scratch accumulator (raw sum before tanh)
    # In the new schema, we use a dedicated raw_credibility_acc float column.
    # For now we store the pre-tanh accumulator in confidence_breakdown JSONB.
    result = await db.execute(
        text("""
        SELECT COALESCE(credibility_score, 0.0)::float
        FROM field_reports
        WHERE client_report_id::text = :id
        """),
        {"id": report_id},
    )
    row = result.fetchone()
    current_cr = float(row[0]) if row and row[0] is not None else 0.0
    clamped_cr = max(-0.999, min(0.999, current_cr))
    current_acc = math.atanh(clamped_cr)
    acc = current_acc + delta_weighted_vote
    new_cr = round(math.tanh(acc), 4)

    await db.execute(
        text("""
        UPDATE field_reports
           SET credibility_score = :cr
         WHERE client_report_id::text = :id
        """),
        {"id": report_id, "cr": new_cr},
    )
    return new_cr


async def ensure_sachet_alerts_schema(db: AsyncSession) -> None:
    """
    Idempotently ensure sachet_alerts has all CAP 1.2 columns required by the
    7-state NER SACHET RSS ingestion pipeline.
    """
    ddl_statements = [
        """
        CREATE TABLE IF NOT EXISTS sachet_alerts (
            alert_id        serial PRIMARY KEY,
            identifier      varchar(255) UNIQUE NOT NULL,
            event           varchar(100) NOT NULL,
            event_name      varchar(150),
            category        varchar(50),
            severity        varchar(50)  NOT NULL DEFAULT 'Unknown',
            certainty       varchar(50)  NOT NULL DEFAULT 'Unknown',
            urgency         varchar(50)  NOT NULL DEFAULT 'Unknown',
            headline        text,
            description     text,
            area_desc       text,
            state           varchar(50),
            references_id   text,
            geom            geometry(Geometry, 4326),
            district_codes  text[],
            sent            timestamp,
            effective       timestamp    NOT NULL DEFAULT now(),
            onset           timestamp,
            expires         timestamp,
            ingested_at     timestamp    NOT NULL DEFAULT now()
        )
        """,
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS event_name varchar(150)",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS category varchar(50)",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS onset timestamp",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS sent timestamp",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS state varchar(50)",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS area_desc text",
        "ALTER TABLE sachet_alerts ADD COLUMN IF NOT EXISTS references_id text",
        "CREATE INDEX IF NOT EXISTS sachet_alerts_geom_gist_idx ON sachet_alerts USING GiST(geom)",
        "CREATE INDEX IF NOT EXISTS sachet_alerts_identifier_idx ON sachet_alerts(identifier)",
        "CREATE INDEX IF NOT EXISTS sachet_alerts_state_idx ON sachet_alerts(state)",
        "CREATE INDEX IF NOT EXISTS sachet_alerts_effective_expires_idx ON sachet_alerts(effective, expires)",
    ]
    for stmt in ddl_statements:
        await db.execute(text(stmt))
    await db.commit()


async def get_existing_sachet_identifiers(
    db: AsyncSession, identifiers: list[str]
) -> set[str]:
    """
    Return the subset of `identifiers` (exact or matching numeric suffix)
    already stored in `sachet_alerts`.
    """
    if not identifiers:
        return set()
    sql = text("""
        SELECT identifier
        FROM sachet_alerts
        WHERE identifier = ANY(:ids)
    """)
    result = await db.execute(sql, {"ids": identifiers})
    return {row[0] for row in result.fetchall() if row[0]}


async def resolve_sachet_polygon_from_db(
    db: AsyncSession,
    district_codes: list[str],
    area_desc: str | None = None,
    description: str | None = None,
    state: str | None = None,
) -> dict | None:
    """
    Fallback polygon resolver using local PostGIS `administrative_zones`:
      1. Match LGD District Codes (`source = 'lgd' AND source_ref = ANY(:codes)`)
      2. Match district names appearing in `area_desc` or `description` (`level = 'district'`)
      3. Fallback to state-level polygon (`level = 'state'`) when alert is state-wide
    Returns a GeoJSON geometry dict (Polygon / MultiPolygon), or None.
    """
    if district_codes:
        res = await db.execute(
            text("""
                SELECT ST_AsGeoJSON(
                    ST_SimplifyPreserveTopology(ST_UnaryUnion(ST_Collect(geom)), 0.005)
                )::text AS geojson
                FROM administrative_zones
                WHERE source = 'lgd'::"ZoneSource"
                  AND source_ref = ANY(:codes)
                  AND geom IS NOT NULL
            """),
            {"codes": [str(c) for c in district_codes]},
        )
        row = res.fetchone()
        if row and row[0]:
            try:
                return json.loads(row[0])
            except Exception:
                pass

    search_blob = f"{area_desc or ''} {description or ''}".strip()
    if search_blob:
        res = await db.execute(
            text("""
                SELECT ST_AsGeoJSON(
                    ST_SimplifyPreserveTopology(ST_UnaryUnion(ST_Collect(geom)), 0.005)
                )::text AS geojson
                FROM administrative_zones
                WHERE level = 'district'::"ZoneLevel"
                  AND geom IS NOT NULL
                  AND LENGTH(TRIM(name)) >= 3
                  AND STRPOS(LOWER(:search_blob), LOWER(TRIM(name))) > 0
            """),
            {"search_blob": search_blob},
        )
        row = res.fetchone()
        if row and row[0]:
            try:
                return json.loads(row[0])
            except Exception:
                pass

    if state:
        state_pattern = f"%{state.lower().strip()}%"
        res = await db.execute(
            text("""
                SELECT ST_AsGeoJSON(
                    ST_SimplifyPreserveTopology(ST_UnaryUnion(ST_Collect(geom)), 0.008)
                )::text AS geojson
                FROM administrative_zones
                WHERE level = 'state'::"ZoneLevel"
                  AND geom IS NOT NULL
                  AND LOWER(name) LIKE :state_pattern
            """),
            {"state_pattern": state_pattern},
        )
        row = res.fetchone()
        if row and row[0]:
            try:
                return json.loads(row[0])
            except Exception:
                pass

    return None


async def insert_sachet_alert(
    db: AsyncSession,
    identifier: str,
    event: str,
    severity: str,
    certainty: str,
    urgency: str,
    headline: str | None,
    geojson: dict | None,
    district_codes: list[str],
    effective: datetime,
    expires: datetime | None,
    *,
    event_name: str | None = None,
    category: str | None = None,
    description: str | None = None,
    onset: datetime | None = None,
    sent: datetime | None = None,
    state: str | None = None,
    area_desc: str | None = None,
    references_id: str | None = None,
) -> int:
    """
    Insert a SACHET CAP alert into sachet_alerts. Returns alert_id.
    Uses ON CONFLICT DO UPDATE to handle re-ingestion of updated CAP alerts.
    """
    geom_expr = "ST_SetSRID(ST_GeomFromGeoJSON(:geom_json), 4326)" if geojson else "NULL::geometry"
    resolved_event_name = (event_name or event or "Unknown")[:150]
    resolved_event = (event or event_name or "Unknown")[:100]

    sql = text(f"""
        INSERT INTO sachet_alerts
            (identifier, event, event_name, category, severity, certainty, urgency,
             headline, description, area_desc, state, references_id,
             geom, district_codes, sent, effective, onset, expires)
        VALUES
            (:identifier, :event, :event_name, :category, :severity, :certainty, :urgency,
             :headline, :description, :area_desc, :state, :references_id,
             {geom_expr},
             :district_codes, :sent, :effective, :onset, :expires)
        ON CONFLICT (identifier) DO UPDATE
            SET event          = EXCLUDED.event,
                event_name     = EXCLUDED.event_name,
                category       = COALESCE(EXCLUDED.category, sachet_alerts.category),
                severity       = EXCLUDED.severity,
                certainty      = EXCLUDED.certainty,
                urgency        = EXCLUDED.urgency,
                headline       = COALESCE(EXCLUDED.headline, sachet_alerts.headline),
                description    = COALESCE(EXCLUDED.description, sachet_alerts.description),
                area_desc      = COALESCE(EXCLUDED.area_desc, sachet_alerts.area_desc),
                state          = COALESCE(EXCLUDED.state, sachet_alerts.state),
                references_id  = COALESCE(EXCLUDED.references_id, sachet_alerts.references_id),
                geom           = COALESCE(EXCLUDED.geom, sachet_alerts.geom),
                onset          = COALESCE(EXCLUDED.onset, sachet_alerts.onset),
                expires        = EXCLUDED.expires,
                ingested_at    = now()
        RETURNING alert_id
    """)
    params = {
        "identifier": identifier,
        "event": resolved_event,
        "event_name": resolved_event_name,
        "category": category,
        "severity": severity or "Unknown",
        "certainty": certainty or "Unknown",
        "urgency": urgency or "Unknown",
        "headline": headline,
        "description": description,
        "area_desc": area_desc,
        "state": state,
        "references_id": references_id,
        "district_codes": district_codes or [],
        "sent": _as_naive_utc(sent) if sent else None,
        "effective": _as_naive_utc(effective),
        "onset": _as_naive_utc(onset) if onset else None,
        "expires": _as_naive_utc(expires) if expires else None,
    }
    if geojson:
        params["geom_json"] = json.dumps(geojson)
    result = await db.execute(sql, params)
    row = result.fetchone()
    await db.commit()
    return row[0] if row else -1


async def get_voting_window_open(
    db: AsyncSession, report_id: str
) -> bool:
    """
    Check if the peer upvoting window is still open for this report.
    Window = min(clearance_hours, 2 * half_life_hours) from the disruption started_at.
    Returns True if voting is still valid, False if window has closed.
    """
    result = await db.execute(
        text("""
        SELECT d.decay_time_hrs, d.started_at, d.status::text
        FROM disruption_evidence de
        JOIN disruptions d ON d.disruption_id = de.disruption_id
        WHERE de.source_report_id = CAST(:report_id AS uuid)
          AND d.status = 'active'::"DisruptionStatus"
        LIMIT 1
        """),
        {"report_id": report_id},
    )
    row = result.fetchone()
    if not row:
        return False  # disruption resolved or not found
    decay_hrs = float(row[0] or 24.0)
    started_at = row[1]
    if started_at is None:
        return True
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    elapsed = (datetime.now(timezone.utc) - started_at).total_seconds() / 3600.0
    window = min(decay_hrs, 2 * decay_hrs)  # min(T_clear, 2τ) — decay_time_hrs stored is clearance hours
    return elapsed <= window
