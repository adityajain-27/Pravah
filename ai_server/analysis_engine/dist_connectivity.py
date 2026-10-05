"""
analysis_engine/dist_connectivity.py
=====================================
APScheduler job (every 30 min) that computes two connectivity scores for
every one of the 125 NER districts (all 7 north-eastern states) and writes
them into the `districts` table.

Coverage
--------
All 125 districts across the 7 NER states are measured FROM A SINGLE
FIXED ORIGIN: Guwahati / Dispur (lat=26.1445, lon=91.7362), the regional
administrative and transport hub.  This gives a comparable "accessibility
from the hub" metric regardless of which state a district belongs to.

    State          Districts
    Assam              35
    Arunachal Pradesh  25
    Manipur            16
    Meghalaya          12
    Nagaland           12
    Mizoram            11
    Tripura             8
    Sikkim              6
    ─────────────────────
    TOTAL             125

Scores
------
connectivity  (Task 1 -- external accessibility)
    How accessible is the district HQ from Guwahati RIGHT NOW compared
    to the disruption-free baseline?

        connectivity(d) = T_base(d) / T_current(d)

    T_base    -- duration (s) on the *baseline* OSRM graph (stored once
                 in the districts table on first run; only refreshed
                 after a full osrm-extract regeneration).
    T_current -- duration (s) on the *live* post-osrm-customize graph,
                 queried fresh every 30 minutes.

    Score in [0.0, 1.0].
      1.00  =>  HQ reachable at exactly baseline travel-time.
      0.50  =>  current journey takes 2x baseline (severe detour).
      0.00  =>  district completely unreachable (no OSRM route).

internal_connectivity  (Task 2 -- within-district road health)
    How functional is the road network INSIDE the district?

    Three complementary signals, each in [0, 1]:

    Signal A  (binary blockage ratio)
        A = 1 - (segments with status in {impassable, heavy_avoid})
                / total_segments_in_district
        Captures roads that are completely or severely blocked.

    Signal B  (speed-throughput ratio -- degraded but passable roads)
        B = sum(min(current_speed, base_speed)) / sum(base_speed)
        Captures partial impairment: a road reduced from 50 km/h to
        5 km/h (flood mud-track) is passable but cripples connectivity.
        min() prevents current > base from inflating the score.

    Signal C  (active disruption severity penalty)
        Weights: critical=1.0, high=0.6, medium=0.3, low=0.1
        C = clamp(1 - sum_severity_weights / total_segments,  0, 1)
        Normalised by total_segments so large districts are not
        penalised more than small ones for equivalent disruption density.

    internal_connectivity(d) = (A + B + C) / 3

    Defaults to 1.0 for districts with no mapped road segments.

districts table  (owned by this module)
----------------------------------------
Denormalised from administrative_zones WHERE level = 'district'.
Two extra columns -- connectivity and internal_connectivity -- are added.

    CREATE TABLE IF NOT EXISTS districts (
        district_id           INT  PRIMARY KEY,
        name                  TEXT NOT NULL,
        state_name            TEXT,
        parent_id             INT,
        area_sqkm             NUMERIC(12, 3),
        hq_lon                DOUBLE PRECISION,
        hq_lat                DOUBLE PRECISION,
        baseline_duration_s   INT,
        connectivity          NUMERIC(5, 4),
        internal_connectivity NUMERIC(5, 4),
        computed_at           TIMESTAMPTZ
    );

Environment variables
---------------------
    DATABASE_URL   PostgreSQL DSN  (same as Node server)
    OSRM_URL       osrm-routed base URL  (default: http://localhost:5000)
                   OR the router/ FastAPI wrapper's /route URL
                   (e.g. https://router.pravah-ner.tech/route)

Standalone
----------
    python -m analysis_engine.dist_connectivity
"""

from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timezone
from typing import Optional

try:
    import httpx
except ImportError:
    httpx = None

try:
    from apscheduler.schedulers.background import BackgroundScheduler
except ImportError:
    BackgroundScheduler = None

try:
    from sqlalchemy import create_engine, text
except ImportError:
    create_engine = text = None

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s -- %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("dist_connectivity")

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

try:
    from dotenv import load_dotenv
    _CUR_DIR = os.path.dirname(os.path.abspath(__file__))
    load_dotenv(os.path.join(_CUR_DIR, ".env"))
    load_dotenv(os.path.join(os.path.dirname(_CUR_DIR), ".env"))
    load_dotenv()
except ImportError:
    pass

DATABASE_URL: str = os.environ.get(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/pravah",
)
OSRM_URL: str = os.environ.get("OSRM_URL", "http://localhost:5000").rstrip("/")

# Fixed origin for all 125 district paths: Guwahati / Dispur
# OSRM coordinate order is longitude, latitude.
GUWAHATI_LON: float = 91.7362
GUWAHATI_LAT: float = 26.1445

# Disruption severity weights used in Signal C of internal_connectivity
SEVERITY_WEIGHT: dict[str, float] = {
    "critical": 1.0,
    "high":     0.6,
    "medium":   0.3,
    "low":      0.1,
}

# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------

_engine = None


def get_engine():
    global _engine
    if create_engine is None:
        raise RuntimeError("sqlalchemy is not installed; database execution cannot start.")
    if _engine is None:
        _engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    return _engine


def ensure_districts_table() -> None:
    """Create the districts table if it does not already exist."""
    ddl = text("""
        CREATE TABLE IF NOT EXISTS districts (
            district_id           INT  PRIMARY KEY,
            name                  TEXT NOT NULL,
            state_name            TEXT,
            parent_id             INT,
            area_sqkm             NUMERIC(12, 3),
            hq_lon                DOUBLE PRECISION,
            hq_lat                DOUBLE PRECISION,
            baseline_duration_s   INT,
            connectivity          NUMERIC(5, 4),
            internal_connectivity NUMERIC(5, 4),
            computed_at           TIMESTAMPTZ
        );
    """)
    with get_engine().begin() as conn:
        conn.execute(ddl)
    log.info("districts table ready")


def fetch_all_ner_districts() -> list[dict]:
    """
    Return all 125 NER districts from administrative_zones WHERE level='district',
    along with their HQ settlement coordinates and parent state name.

    The level='district' filter covers all 7 NER states automatically.

    Returns list of dicts:
        zone_id, name, parent_id, state_name, area_sqkm, hq_lon, hq_lat
    """
    sql = text("""
        SELECT
            az.zone_id,
            az.name,
            az.parent_id,
            az.area_sqkm,
            parent_state.name       AS state_name,
            COALESCE(
                ST_X(hq_s.geom::geometry),
                ST_X(ST_PointOnSurface(az.geom)),
                ST_X(ST_Centroid(az.geom))
            ) AS hq_lon,
            COALESCE(
                ST_Y(hq_s.geom::geometry),
                ST_Y(ST_PointOnSurface(az.geom)),
                ST_Y(ST_Centroid(az.geom))
            ) AS hq_lat
        FROM administrative_zones az
        LEFT JOIN administrative_zones parent_state
               ON parent_state.zone_id = az.parent_id
              AND parent_state.level   = 'state'
        LEFT JOIN LATERAL (
            SELECT s.geom
            FROM settlements s
            WHERE s.kind = 'administrative_hq'
              AND az.geom IS NOT NULL
              AND ST_Contains(az.geom, s.geom)
            LIMIT 1
        ) hq_s ON TRUE
        WHERE az.level = 'district'
        ORDER BY state_name, az.name
    """)
    with get_engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    districts = [dict(r) for r in rows]
    log.info("Fetched %d NER districts.", len(districts))
    return districts


def fetch_district_segments(district_id: int) -> list[dict]:
    """
    Return all road segments for a district joined with live segment_state.

    Returns list of dicts:
        segment_id, base_speed, current_speed, status
    """
    sql = text("""
        SELECT
            rs.segment_id,
            rs.base_speed,
            rs.current_speed,
            COALESCE(ss.status, 'open') AS status
        FROM road_segments rs
        LEFT JOIN segment_state ss ON ss.segment_id = rs.segment_id
        WHERE rs.zone_id    = :district_id
          AND rs.base_speed IS NOT NULL
          AND rs.base_speed  > 0
    """)
    with get_engine().connect() as conn:
        rows = conn.execute(sql, {"district_id": district_id}).mappings().all()
    return [dict(r) for r in rows]


def fetch_active_disruptions(district_id: int) -> list[dict]:
    """
    Return all currently active disruptions assigned to this district.

    Returns list of dicts: disruption_id, severity
    """
    sql = text("""
        SELECT disruption_id, severity
        FROM disruptions
        WHERE zone_id = :district_id
          AND status  = 'active'
    """)
    with get_engine().connect() as conn:
        rows = conn.execute(sql, {"district_id": district_id}).mappings().all()
    return [dict(r) for r in rows]


def fetch_stored_baseline(district_id: int) -> Optional[int]:
    """Read the previously stored baseline_duration_s from the districts table."""
    sql = text("""
        SELECT baseline_duration_s
        FROM districts
        WHERE district_id = :district_id
    """)
    with get_engine().connect() as conn:
        row = conn.execute(sql, {"district_id": district_id}).fetchone()
    return int(row[0]) if (row and row[0] is not None) else None


def upsert_district_row(
    district: dict,
    baseline_s: Optional[int],
    connectivity: Optional[float],
    internal_connectivity: float,
) -> None:
    """Insert or update a district row in the districts table."""
    sql = text("""
        INSERT INTO districts
            (district_id, name, state_name, parent_id, area_sqkm,
             hq_lon, hq_lat,
             baseline_duration_s, t_base, connectivity, internal_connectivity,
             computed_at)
        VALUES
            (:district_id, :name, :state_name, :parent_id, :area_sqkm,
             :hq_lon, :hq_lat,
             :baseline_s, :baseline_s, :connectivity, :internal_connectivity,
             :computed_at)
        ON CONFLICT (district_id) DO UPDATE SET
            name                  = EXCLUDED.name,
            state_name            = EXCLUDED.state_name,
            parent_id             = EXCLUDED.parent_id,
            area_sqkm             = EXCLUDED.area_sqkm,
            hq_lon                = COALESCE(EXCLUDED.hq_lon,  districts.hq_lon),
            hq_lat                = COALESCE(EXCLUDED.hq_lat,  districts.hq_lat),
            baseline_duration_s   = COALESCE(EXCLUDED.baseline_duration_s,
                                             districts.baseline_duration_s),
            t_base                = COALESCE(EXCLUDED.t_base,
                                             districts.t_base),
            connectivity          = EXCLUDED.connectivity,
            internal_connectivity = EXCLUDED.internal_connectivity,
            computed_at           = EXCLUDED.computed_at
    """)
    with get_engine().begin() as conn:
        conn.execute(sql, {
            "district_id":           district["zone_id"],
            "name":                  district["name"],
            "state_name":            district.get("state_name"),
            "parent_id":             district.get("parent_id"),
            "area_sqkm":             district.get("area_sqkm"),
            "hq_lon":                district.get("hq_lon"),
            "hq_lat":                district.get("hq_lat"),
            "baseline_s":            baseline_s,
            "connectivity":          round(connectivity, 4) if connectivity is not None else None,
            "internal_connectivity": round(internal_connectivity, 4),
            "computed_at":           datetime.now(timezone.utc),
        })


# ---------------------------------------------------------------------------
# OSRM helpers
# ---------------------------------------------------------------------------

class OsrmUnavailable(Exception):
    """OSRM could not be reached or returned an error. NOT the same as "no route":
    a district must never be scored as cut off just because OSRM was down."""


def osrm_duration(
    origin_lon: float, origin_lat: float,
    dest_lon: float,   dest_lat: float,
) -> Optional[float]:
    """
    Call OSRM /route/v1/driving and return route duration in seconds,
    or None if the district is unreachable or the request fails.

    Uses synchronous httpx -- safe inside APScheduler thread workers.
    OSRM coordinate order: longitude, latitude.
    """
    coords = (
        f"{origin_lon:.6f},{origin_lat:.6f}"
        f";{dest_lon:.6f},{dest_lat:.6f}"
    )
    # Two supported deployments:
    #   1. raw osrm-routed  -> OSRM_URL=http://host:5000
    #                          GET {OSRM_URL}/route/v1/driving/{coords}
    #   2. router/ FastAPI wrapper -> OSRM_URL=https://router.pravah-ner.tech/route
    #                          GET {OSRM_URL}?coordinates={coords}
    #      (the wrapper only exposes /route with a `coordinates` query param,
    #       not the /route/v1/driving/... path, so the raw-OSRM URL 404s on it)
    if OSRM_URL.endswith("/route"):
        url = OSRM_URL
        params = {
            "coordinates": coords,
            "overview": "false",
            "annotations": "false",
            "steps": "false",
        }
    else:
        url = f"{OSRM_URL}/route/v1/driving/{coords}"
        params = {"overview": "false"}
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(url, params=params)
        data = resp.json()
    except Exception as exc:
        log.warning(
            "OSRM request failed (%.4f,%.4f)->(%.4f,%.4f): %s",
            origin_lon, origin_lat, dest_lon, dest_lat, exc,
        )
        raise OsrmUnavailable(str(exc)) from exc

    code = data.get("code") if isinstance(data, dict) else None
    if code == "Ok" and data.get("routes"):
        return float(data["routes"][0]["duration"])
    if code in ("NoRoute", "NoSegment"):
        return None   # genuine "no route" => district cut off
    # Anything else (HTTP 5xx body, InvalidQuery, TooBig, router wrapper error...)
    # is an OSRM problem, not evidence that the district is unreachable.
    raise OsrmUnavailable(f"OSRM returned code={code!r} status={resp.status_code}")


def get_baseline_duration(district: dict) -> Optional[int]:
    """
    Return the Guwahati->HQ baseline (disruption-free) travel-time in seconds.

    Strategy:
      1. Read from the districts table if already stored (0 OSRM calls --
         baseline does NOT change on every 30-min cycle).
      2. If missing (first run or newly added district), call OSRM once and
         return it; the caller's upsert will persist it.

    To force a baseline refresh after a fresh osrm-extract, NULL the
    baseline_duration_s column for the affected district rows:
        UPDATE districts SET baseline_duration_s = NULL WHERE ...;
    """
    stored = fetch_stored_baseline(district["zone_id"])
    if stored is not None:
        return stored

    hq_lon = district.get("hq_lon")
    hq_lat = district.get("hq_lat")
    if hq_lon is None or hq_lat is None:
        log.warning(
            "District '%s' (%s) has no HQ settlement coords -- baseline skipped.",
            district["name"], district.get("state_name", "?"),
        )
        return None

    log.info(
        "  First-time baseline: Guwahati -> %s, %s ...",
        district["name"], district.get("state_name", ""),
    )
    dur = osrm_duration(GUWAHATI_LON, GUWAHATI_LAT, hq_lon, hq_lat)
    if dur is None:
        log.warning("  No OSRM route found for baseline of %s.", district["name"])
    return int(dur) if dur is not None else None


# ---------------------------------------------------------------------------
# Score calculators
# ---------------------------------------------------------------------------

def compute_connectivity(district: dict, baseline_s: Optional[int]) -> Optional[float]:
    """
    Task 1 -- External connectivity score in [0.0, 1.0].

    Formula:
        connectivity(d) = T_base(d) / T_current(d)

    where T_base and T_current are OSRM durations (seconds) from
    Guwahati HQ to district d's administrative HQ.

    This is computed for all 125 NER districts from the single fixed
    Guwahati origin, giving a uniform cross-state accessibility baseline.

    Edge cases:
        - HQ coords missing         => None (unknown, NOT cut off)
        - Baseline unavailable      => None (unknown, NOT cut off)
        - OSRM returns no route     => 0.0  (district completely cut off)
        - OSRM down / errors        => raises OsrmUnavailable; the job keeps the
                                       previous row so the API flags it stale
        - current < baseline        => clamped to 1.0  (routing/float noise)

    Interpretation:
        1.00 -- fully accessible at baseline speed
        0.75 -- 33% travel-time increase (e.g. major bridge down, detour)
        0.50 -- 2x travel-time (severe disruption, long alternate route)
        0.00 -- no route from Guwahati at all (total isolation)
    """
    hq_lon = district.get("hq_lon")
    hq_lat = district.get("hq_lat")

    if hq_lon is None or hq_lat is None:
        return None
    if baseline_s is None or baseline_s <= 0:
        return None

    current_s = osrm_duration(GUWAHATI_LON, GUWAHATI_LAT, hq_lon, hq_lat)
    if current_s is None or current_s <= 0:
        return 0.0   # district unreachable from Guwahati right now

    return min(1.0, baseline_s / current_s)


def compute_internal_connectivity(district_id: int) -> float:
    """
    Task 2 -- Internal (within-district) connectivity score in [0.0, 1.0].

    Averages three normalised signals:

    Signal A  (blockage ratio)
        A = 1 - (# segs with status in {impassable, heavy_avoid}) / total_segs
        Segments with status 'soft_avoid' or 'open' are not counted as blocked;
        they already impair Signal B via reduced current_speed.

    Signal B  (speed-throughput ratio)
        B = sum(min(current_speed, base_speed)) / sum(base_speed)
        Uses min() to prevent inflated scores if current > base (noise guard).
        A segment with current_speed=NULL is treated as running at base_speed.

    Signal C  (disruption severity penalty, normalised by segment count)
        severity weights: critical=1.0, high=0.6, medium=0.3, low=0.1
        C = clamp(1 - sum(weights) / total_segs,  0.0,  1.0)
        Dividing by total_segs ensures large districts with the same
        disruption *density* as small ones get the same penalty.

    internal_connectivity(d) = (A + B + C) / 3

    Returns 1.0 for districts with no mapped road segments
    (unmapped => not impaired rather than fully cut off).
    """
    segments = fetch_district_segments(district_id)
    total = len(segments)

    if total == 0:
        log.debug(
            "  No segment data for district %d; internal_connectivity=1.0",
            district_id,
        )
        return 1.0

    # Signal A: blockage ratio
    blocked_statuses = {"impassable", "heavy_avoid"}
    blocked = sum(1 for s in segments if s["status"] in blocked_statuses)
    signal_a = 1.0 - (blocked / total)

    # Signal B: speed-throughput ratio
    sum_base = sum(float(s["base_speed"]) for s in segments)
    sum_current = sum(
        min(
            float(s["current_speed"]) if s["current_speed"] is not None
            else float(s["base_speed"]),
            float(s["base_speed"]),
        )
        for s in segments
    )
    signal_b = (sum_current / sum_base) if sum_base > 0 else 1.0

    # Signal C: disruption severity penalty
    disruptions = fetch_active_disruptions(district_id)
    severity_sum = sum(
        SEVERITY_WEIGHT.get(str(d["severity"]), 0.0) for d in disruptions
    )
    signal_c = max(0.0, min(1.0, 1.0 - severity_sum / total))

    return round((signal_a + signal_b + signal_c) / 3.0, 4)


# ---------------------------------------------------------------------------
# Main job
# ---------------------------------------------------------------------------

def run_connectivity_job(target_district_ids: Optional[list[int]] = None) -> dict:
    """
    Entry point invoked by APScheduler every 30 minutes or via API route.

    Computes connectivity + internal_connectivity for NER districts
    (Guwahati as the single origin for Task 1) and upserts results into the
    districts table.

    OSRM call budget per run:
      - Task 1 baseline:  0 calls if already stored, else up to 125 (first run only)
      - Task 1 current:   125 calls  (one per district, every run)
      - Total on steady-state run: 125 OSRM calls
      - At ~80-150 ms/call: ~10-19 s for OSRM traffic, well within 30 min.

    DB query budget per run:
      - 2 queries per district (segments + disruptions) = 250 queries
    """
    log.info("=" * 64)
    log.info("District Connectivity Job  --  START  (NER districts)")
    log.info("=" * 64)
    t0 = time.monotonic()

    ok = 0
    failed = 0
    total = 0

    try:
        ensure_districts_table()
        districts = fetch_all_ner_districts()
        if target_district_ids:
            districts = [d for d in districts if d["zone_id"] in target_district_ids]
        total = len(districts)

        for d in districts:
            label = f"{d['name']} ({d.get('state_name', '?')})"
            try:
                baseline_s     = get_baseline_duration(d)
                conn_score     = compute_connectivity(d, baseline_s)
                int_conn_score = compute_internal_connectivity(d["zone_id"])
                upsert_district_row(d, baseline_s, conn_score, int_conn_score)
                log.info(
                    "  %-42s  conn=%s  int_conn=%5.3f  base=%s s",
                    label,
                    f"{conn_score:5.3f}" if conn_score is not None else "  N/A",
                    int_conn_score,
                    baseline_s if baseline_s is not None else "N/A",
                )
                ok += 1
            except OsrmUnavailable as exc:
                # Leave the existing row untouched: computed_at stops advancing,
                # so /situational-awareness flags it stale instead of showing 0%.
                log.error("  SKIPPED (OSRM unavailable, previous scores kept): %s -- %s", label, exc)
                failed += 1
            except Exception:
                log.exception("  FAILED: %s", label)
                failed += 1

    except Exception:
        log.exception("District Connectivity Job -- fatal error")

    elapsed = time.monotonic() - t0
    log.info("=" * 64)
    log.info(
        "District Connectivity Job  --  DONE  %d ok / %d failed  (%.1fs)",
        ok, failed, elapsed,
    )
    log.info("=" * 64)
    return {
        "status": "success" if failed == 0 and ok > 0 else "partial_success" if ok > 0 else "failed" if failed > 0 else "no_districts",
        "ok": ok,
        "failed": failed,
        "elapsed_seconds": round(elapsed, 2),
        "total": total,
    }


# ---------------------------------------------------------------------------
# Scheduler bootstrap
# ---------------------------------------------------------------------------

def start_scheduler() -> BackgroundScheduler:
    """
    Create and start the APScheduler background scheduler.

    Call once from the FastAPI lifespan context manager so the scheduler
    lifecycle is tied to the application.

    Usage in ai_server/main.py::

        from contextlib import asynccontextmanager
        from fastapi import FastAPI
        from analysis_engine.dist_connectivity import start_scheduler

        @asynccontextmanager
        async def lifespan(app: FastAPI):
            scheduler = start_scheduler()
            yield
            scheduler.shutdown(wait=False)

        app = FastAPI(lifespan=lifespan)
    """
    if BackgroundScheduler is None:
        raise RuntimeError("apscheduler is not installed; background scheduler cannot be started.")
    scheduler = BackgroundScheduler(timezone="Asia/Kolkata")
    scheduler.add_job(
        run_connectivity_job,
        trigger="interval",
        minutes=30,
        id="district_connectivity",
        max_instances=1,                            # never overlap two runs
        coalesce=True,                              # missed run -> fire once
        next_run_time=datetime.now(timezone.utc),  # fire immediately on startup
    )
    scheduler.start()
    log.info("APScheduler started -- district_connectivity fires every 30 min.")
    return scheduler


# ---------------------------------------------------------------------------
# Main entrypoint
# ---------------------------------------------------------------------------

def main(district_ids: Optional[list[int]] = None) -> dict:
    """
    Main entrypoint for district connectivity computation.
    Can be invoked directly via CLI or called by FastAPI routes.
    """
    return run_connectivity_job(target_district_ids=district_ids)


if __name__ == "__main__":
    main()
