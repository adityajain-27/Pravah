from __future__ import annotations
"""
sachet_ingest.py

Ingests SACHET (NDMA Common Alerting Protocol 1.2) RSS feeds across all 7 NER states:
  - assam, arunachal, meghalaya, manipur, mizoram, nagaland, tripura

Pipeline stages per state:
  1. Fetch RSS feed (`/cap_public_website/rss/rss_{state}.xml`).
  2. Filter items by CAP category (`Geo`, `Met`, `Transport`, `Infra`).
  3. Identify unread alerts (exclude identifiers/GUIDs already in `sachet_alerts`).
  4. Fetch full CAP 1.2 XML (`/cap_public_website/FetchXMLFile?identifier={guid}`).
  5. In-Batch Deduplication (handles multi-hour polling intervals where the unread
     RSS feed accumulates multiple versions/revisions of the same alert):
       - Pass 1: Explicit CAP `<cap:references>` supersession pruning.
       - Pass 2: Canonical `(state, category, normalized_event, area_key)` grouping —
                 keeps only the newest alert per group.
       - Pass 3: District subset supersession — drops older unread alerts whose
                 affected LGD district set is a subset of a newer unread alert
                 for the same hazard in the same batch.
  6. Resolve polygon (`geom`) via 4-tier fallback:
       - Tier 1: Inline `<cap:polygon>` in CAP XML
       - Tier 2: `/cap_public_website/FetchPolygonXMLFile`
       - Tier 3: PostGIS `administrative_zones` union by LGD District Codes / district names
       - Tier 4: `/cap_public_website/FetchAlertPolygonFromGeoserver` bbox or CWC gauge buffer
  7. Persist into `sachet_alerts` table.
"""

import asyncio
import json
import logging
import math
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.db import (
    SessionLocal,
    ensure_sachet_alerts_schema,
    insert_sachet_alert,
    resolve_sachet_polygon_from_db,
)

logger = logging.getLogger(__name__)

SACHET_BASE_URL = os.environ.get("SACHET_BASE_URL", "https://sachet.ndma.gov.in").rstrip("/")
RSS_PATH_TEMPLATE = "/cap_public_website/rss/rss_{state}.xml"
CAP_XML_PATH = "/cap_public_website/FetchXMLFile"
POLYGON_XML_PATH = "/cap_public_website/FetchPolygonXMLFile"
GEOSERVER_POLYGON_PATH = "/cap_public_website/FetchAlertPolygonFromGeoserver"

# All 7 Sister NER states verified against https://sachet.ndma.gov.in/cap_public_website/rss/rss_{state}.xml
DEFAULT_NER_STATES: list[str] = [
    "assam",
    "arunachal",
    "meghalaya",
    "manipur",
    "mizoram",
    "nagaland",
    "tripura",
]

# Relevant CAP 1.2 categories for PRAVAAH road & logistics disruption intelligence
RELEVANT_CATEGORIES: set[str] = {"geo", "met", "transport", "infra"}


def get_configured_ner_states() -> list[str]:
    env_val = os.environ.get("SACHET_STATES", "").strip()
    if env_val:
        states = [s.strip().lower() for s in env_val.split(",") if s.strip()]
        if states:
            return states
    return list(DEFAULT_NER_STATES)


def _extract_numeric_guid(identifier: str | None) -> str:
    """
    Extract the base numeric SACHET ID from either an RSS GUID ('1791192853857010')
    or a CAP identifier ('IN-1791192853857010_10') so both representations match.
    """
    if not identifier:
        return ""
    s = identifier.strip()
    m = re.search(r"(\d{10,})", s)
    return m.group(1) if m else s


def _parse_datetime(value: str | None) -> datetime | None:
    if not value or not value.strip():
        return None
    raw = value.strip()
    # Try ISO-8601 first (e.g. '2026-10-05T15:06:50+05:30')
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        pass
    # Try RFC-2822 from RSS <pubDate> (e.g. 'Mon, 05 Oct 2026 09:36:52 GMT')
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _normalize_event_key(event: str | None) -> str:
    """
    Canonicalize free-text CAP <event> strings so minor phrasing differences
    across consecutive bulletins (e.g. 'Thunderstorms with Lightning' vs
    'Thunderstorm with Lightning') map to the same hazard family during
    in-batch deduplication.
    """
    if not event:
        return "unknown"
    s = event.lower().strip()
    if "landslide" in s or "mudslide" in s or "land slide" in s or "rockfall" in s:
        return "landslide"
    if "flash flood" in s:
        return "flash_flood"
    if "flood" in s or "inundation" in s:
        return "flood"
    if "thunderstorm" in s or "lightning" in s or "lightening" in s:
        return "thunderstorm_lightning"
    if "heavy rain" in s or "very heavy rain" in s or "extremely heavy rain" in s:
        return "heavy_rain"
    if "rain" in s or "rainfall" in s:
        return "rain"
    if "cyclone" in s or "squall" in s or "gale" in s:
        return "cyclone_wind"
    if "earthquake" in s:
        return "earthquake"
    if "forest fire" in s or "wildfire" in s:
        return "forest_fire"
    # Fallback: alphanumeric slug
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "unknown"


def _normalize_area_key(district_codes: list[str], area_desc: str | None) -> str:
    if district_codes:
        return "lgd:" + ",".join(sorted({str(c).strip() for c in district_codes if str(c).strip()}))
    if area_desc:
        cleaned = re.sub(r"\s+", " ", area_desc.lower()).strip()
        return "area:" + cleaned
    return "area:statewide"


def _build_rich_description(
    raw_description: str | None,
    headline: str | None,
    area_desc: str | None,
    instruction: str | None,
    rss_title: str | None,
) -> str:
    """
    Preserve all event details for the Evidence Engine.
    In SACHET:
      - IMD alerts often leave <cap:description/> empty and put the full forecast
        inside <cap:headline> (and RSS <title>).
      - CWC flood alerts put the summary in <cap:headline> and the exact river
        gauge readings (water level, warning level, danger level, trend) in <cap:description>.
    Combining them ensures `sachet_alerts.description` never loses critical context.
    """
    parts: list[str] = []
    primary_headline = (headline or rss_title or "").strip()
    desc = (raw_description or "").strip()

    if primary_headline:
        parts.append(primary_headline)
    if desc and desc.lower() != primary_headline.lower():
        parts.append(desc)
    if area_desc and area_desc.strip():
        area_clean = area_desc.strip()
        if area_clean.lower() not in " ".join(parts).lower():
            parts.append(f"Affected Area: {area_clean}.")
    if instruction and instruction.strip():
        inst_clean = instruction.strip()
        if inst_clean.lower() not in " ".join(parts).lower():
            parts.append(f"Instruction: {inst_clean}")

    return " | ".join(parts) if parts else "Government CAP alert issued via SACHET."


def _coords_to_geojson_polygon(coords_lat_lon: list[tuple[float, float]]) -> dict | None:
    """Convert [(lat, lon), ...] into a closed GeoJSON Polygon ([lon, lat] order)."""
    if not coords_lat_lon or len(coords_lat_lon) < 3:
        return None
    ring = [[float(lon), float(lat)] for lat, lon in coords_lat_lon]
    if ring[0] != ring[-1]:
        ring.append(list(ring[0]))
    if len(ring) < 4:
        return None
    return {"type": "Polygon", "coordinates": [ring]}


def _point_circle_geojson(lat: float, lon: float, radius_km: float = 5.0, points: int = 16) -> dict:
    """Create a small octagonal/circular GeoJSON Polygon around a point (e.g. CWC river gauge)."""
    ring: list[list[float]] = []
    d_lat = radius_km / 111.32
    d_lon = radius_km / (111.32 * max(0.2, math.cos(math.radians(lat))))
    for i in range(points):
        angle = 2.0 * math.pi * i / points
        p_lat = round(lat + d_lat * math.sin(angle), 6)
        p_lon = round(lon + d_lon * math.cos(angle), 6)
        ring.append([p_lon, p_lat])
    ring.append(list(ring[0]))
    return {"type": "Polygon", "coordinates": [ring]}


def _parse_polygon_string(poly_text: str | None) -> list[tuple[float, float]]:
    if not poly_text or not poly_text.strip():
        return []
    coords: list[tuple[float, float]] = []
    for pair in poly_text.strip().split():
        if "," not in pair:
            continue
        parts = pair.split(",")
        try:
            lat, lon = float(parts[0]), float(parts[1])
            if math.isfinite(lat) and math.isfinite(lon):
                coords.append((lat, lon))
        except ValueError:
            continue
    return coords


def parse_rss_items(rss_xml: str, state: str) -> list[dict[str, Any]]:
    """Parse `<item>` blocks from a state's SACHET RSS XML."""
    items: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(rss_xml)
    except ET.ParseError:
        logger.warning("Failed to parse RSS XML for state=%s", state)
        return items

    for item_el in root.findall(".//item"):
        guid = (item_el.findtext("guid") or "").strip()
        title = (item_el.findtext("title") or "").strip()
        category = (item_el.findtext("category") or "").strip()
        link = (item_el.findtext("link") or "").strip()
        pub_date = (item_el.findtext("pubDate") or "").strip()
        if not guid:
            continue
        items.append({
            "state": state,
            "rss_guid": guid,
            "numeric_guid": _extract_numeric_guid(guid),
            "rss_title": title,
            "rss_category": category,
            "rss_link": link,
            "rss_pub_date": _parse_datetime(pub_date),
        })
    return items


def parse_cap_xml(cap_xml: str, rss_item: dict[str, Any]) -> dict[str, Any] | None:
    """
    Parse a full OASIS CAP 1.2 `<cap:alert>` XML document and merge with RSS item metadata.
    """
    try:
        root = ET.fromstring(cap_xml)
    except ET.ParseError:
        logger.warning("Failed to parse CAP XML for guid=%s", rss_item.get("rss_guid"))
        return None

    def _find_text(parent: ET.Element, local_name: str) -> str | None:
        for el in parent:
            tag_local = el.tag.split("}")[-1] if "}" in el.tag else el.tag
            if tag_local == local_name:
                return (el.text or "").strip() if el.text else None
        return None

    identifier = _find_text(root, "identifier") or rss_item["rss_guid"]
    sender = _find_text(root, "sender")
    sent_str = _find_text(root, "sent")
    msg_type = _find_text(root, "msgType") or "Alert"
    references = _find_text(root, "references")

    # Find <info> blocks (prefer English if multiple exist)
    info_blocks = [
        el for el in root
        if (el.tag.split("}")[-1] if "}" in el.tag else el.tag) == "info"
    ]
    if not info_blocks:
        return None

    chosen_info = info_blocks[0]
    for inf in info_blocks:
        lang = (_find_text(inf, "language") or "").lower()
        if lang.startswith("en"):
            chosen_info = inf
            break

    category = _find_text(chosen_info, "category") or rss_item.get("rss_category") or "Met"
    event_name = _find_text(chosen_info, "event") or "Weather Alert"
    urgency = _find_text(chosen_info, "urgency") or "Unknown"
    severity = _find_text(chosen_info, "severity") or "Unknown"
    certainty = _find_text(chosen_info, "certainty") or "Unknown"
    effective_dt = _parse_datetime(_find_text(chosen_info, "effective"))
    onset_dt = _parse_datetime(_find_text(chosen_info, "onset"))
    expires_dt = _parse_datetime(_find_text(chosen_info, "expires"))
    sent_dt = _parse_datetime(sent_str) or rss_item.get("rss_pub_date")

    headline = _find_text(chosen_info, "headline")
    raw_description = _find_text(chosen_info, "description")
    instruction = _find_text(chosen_info, "instruction")

    # Parse <area> block(s)
    area_descs: list[str] = []
    district_codes: list[str] = []
    inline_coords: list[tuple[float, float]] = []
    gauge_point: tuple[float, float] | None = None

    for child in chosen_info:
        c_tag = child.tag.split("}")[-1] if "}" in child.tag else child.tag
        if c_tag == "area":
            ad = _find_text(child, "areaDesc")
            if ad:
                area_descs.append(ad)
            poly_str = _find_text(child, "polygon")
            if poly_str and not inline_coords:
                inline_coords = _parse_polygon_string(poly_str)

            # Check <altitude> and <ceiling> (used by CWC river flood alerts for lat/lon)
            alt_str = _find_text(child, "altitude")
            ceil_str = _find_text(child, "ceiling")
            if alt_str and ceil_str:
                try:
                    lat_v, lon_v = float(alt_str), float(ceil_str)
                    if 20.0 <= lat_v <= 32.0 and 88.0 <= lon_v <= 98.0:
                        gauge_point = (lat_v, lon_v)
                except ValueError:
                    pass

            for sub in child:
                s_tag = sub.tag.split("}")[-1] if "}" in sub.tag else sub.tag
                if s_tag == "geocode":
                    v_name = _find_text(sub, "valueName") or ""
                    v_val = _find_text(sub, "value") or ""
                    if "lgd" in v_name.lower() and v_val:
                        district_codes.append(v_val.strip())

    area_desc = "; ".join(area_descs) if area_descs else None
    rich_description = _build_rich_description(
        raw_description=raw_description,
        headline=headline,
        area_desc=area_desc,
        instruction=instruction,
        rss_title=rss_item.get("rss_title"),
    )

    effective_final = effective_dt or onset_dt or sent_dt or datetime.now(timezone.utc)

    return {
        "state": rss_item["state"],
        "rss_guid": rss_item["rss_guid"],
        "numeric_guid": rss_item["numeric_guid"],
        "identifier": identifier,
        "sender": sender,
        "sent": sent_dt,
        "msg_type": msg_type,
        "references": references,
        "category": category,
        "event_name": event_name,
        "urgency": urgency,
        "severity": severity,
        "certainty": certainty,
        "effective": effective_final,
        "onset": onset_dt or effective_final,
        "expires": expires_dt,
        "headline": headline or rss_item.get("rss_title"),
        "description": rich_description,
        "area_desc": area_desc,
        "district_codes": list(dict.fromkeys(district_codes)),
        "inline_coords": inline_coords,
        "gauge_point": gauge_point,
    }


def deduplicate_unread_batch(alerts: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Deduplicate an unread batch of CAP alerts for a state so that if the RSS feed
    accumulated multiple versions/revisions of the same alert between polls, ONLY
    the most recent version is preserved.

    Returns `(winners, dropped_details)`.
    """
    if len(alerts) <= 1:
        return alerts, []

    dropped: list[dict[str, Any]] = []

    # ── Pass 1: Explicit CAP <references> Supersession Pruning ────────────────
    referenced_numeric_ids: set[str] = set()
    referenced_raw_ids: set[str] = set()
    for a in alerts:
        refs = a.get("references") or ""
        if not refs:
            continue
        for token in re.split(r"[\s,]+", refs):
            token = token.strip()
            if not token:
                continue
            referenced_raw_ids.add(token)
            num_id = _extract_numeric_guid(token)
            if num_id and num_id != a.get("numeric_guid"):
                referenced_numeric_ids.add(num_id)

    after_pass1: list[dict[str, Any]] = []
    for a in alerts:
        if a["identifier"] in referenced_raw_ids or (
            a["numeric_guid"] and a["numeric_guid"] in referenced_numeric_ids
        ):
            dropped.append({
                "identifier": a["identifier"],
                "state": a["state"],
                "event_name": a["event_name"],
                "reason": "superseded_by_cap_references",
            })
        else:
            after_pass1.append(a)

    # ── Pass 2: Canonical (state, category, norm_event, area_key) Grouping ────
    groups: dict[tuple[str, str, str, str], list[dict[str, Any]]] = {}
    for a in after_pass1:
        key = (
            a["state"],
            (a.get("category") or "met").lower(),
            _normalize_event_key(a.get("event_name")),
            _normalize_area_key(a.get("district_codes") or [], a.get("area_desc")),
        )
        groups.setdefault(key, []).append(a)

    after_pass2: list[dict[str, Any]] = []
    for key, members in groups.items():
        # Sort newest first by sent -> effective -> onset -> numeric_guid
        members.sort(
            key=lambda x: (
                x.get("sent") or x.get("effective") or datetime.min.replace(tzinfo=timezone.utc),
                x.get("effective") or datetime.min.replace(tzinfo=timezone.utc),
                x.get("numeric_guid") or "",
            ),
            reverse=True,
        )
        winner = members[0]
        after_pass2.append(winner)
        for older in members[1:]:
            dropped.append({
                "identifier": older["identifier"],
                "superseded_by": winner["identifier"],
                "state": older["state"],
                "event_name": older["event_name"],
                "area_desc": older.get("area_desc"),
                "reason": "newer_version_in_same_area_and_event",
            })

    # ── Pass 3: District Subset Supersession within (state, category, norm_event) ──
    # If an older alert covers districts {653} and a newer alert in the same batch
    # for the same hazard covers {653, 271}, preserve only the newer superset alert.
    hazard_buckets: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for a in after_pass2:
        h_key = (
            a["state"],
            (a.get("category") or "met").lower(),
            _normalize_event_key(a.get("event_name")),
        )
        hazard_buckets.setdefault(h_key, []).append(a)

    winners: list[dict[str, Any]] = []
    for h_key, bucket in hazard_buckets.items():
        bucket.sort(
            key=lambda x: (
                x.get("sent") or x.get("effective") or datetime.min.replace(tzinfo=timezone.utc),
                x.get("numeric_guid") or "",
            ),
            reverse=True,
        )
        kept_in_bucket: list[dict[str, Any]] = []
        for candidate in bucket:
            cand_codes = set(candidate.get("district_codes") or [])
            superseded_by_newer = None
            if cand_codes:
                for newer in kept_in_bucket:
                    newer_codes = set(newer.get("district_codes") or [])
                    if newer_codes and cand_codes.issubset(newer_codes):
                        superseded_by_newer = newer
                        break
            if superseded_by_newer is not None:
                dropped.append({
                    "identifier": candidate["identifier"],
                    "superseded_by": superseded_by_newer["identifier"],
                    "state": candidate["state"],
                    "event_name": candidate["event_name"],
                    "area_desc": candidate.get("area_desc"),
                    "reason": "district_subset_of_newer_alert_in_batch",
                })
            else:
                kept_in_bucket.append(candidate)
        winners.extend(kept_in_bucket)

    return winners, dropped


async def _resolve_alert_polygon(
    client: httpx.AsyncClient,
    db: AsyncSession,
    alert: dict[str, Any],
) -> tuple[dict | None, str]:
    """
    Resolve a GeoJSON Polygon/MultiPolygon for `alert` using the 4-tier fallback chain.
    Returns `(geojson_dict, source_label)`.
    """
    # Tier 1: Inline <cap:polygon> inside CAP XML
    if alert.get("inline_coords"):
        poly = _coords_to_geojson_polygon(alert["inline_coords"])
        if poly:
            return poly, "cap_inline_polygon"

    # Tier 2: CWC gauge station coordinates from <cap:altitude>/<cap:ceiling> if present
    if alert.get("gauge_point"):
        g_lat, g_lon = alert["gauge_point"]
        return _point_circle_geojson(g_lat, g_lon, radius_km=5.0), "cwc_gauge_buffer"

    # Tier 3: PostGIS `administrative_zones` union by LGD District Codes, district names in text, or state
    db_poly = await resolve_sachet_polygon_from_db(
        db=db,
        district_codes=alert.get("district_codes") or [],
        area_desc=alert.get("area_desc"),
        description=alert.get("description"),
        state=alert.get("state"),
    )
    if db_poly:
        return db_poly, "postgis_administrative_zones"

    # Tier 4a: SACHET Geoserver metadata endpoint (`FetchAlertPolygonFromGeoserver`)
    try:
        r = await client.get(
            f"{SACHET_BASE_URL}{GEOSERVER_POLYGON_PATH}",
            params={"identifier": alert["rss_guid"]},
            timeout=6.0,
        )
        if r.status_code == 200 and r.text.strip():
            data = r.json()
            rec = data[0] if isinstance(data, list) and data else (data if isinstance(data, dict) else None)
            if rec:
                min_lat = rec.get("min_lat")
                max_lat = rec.get("max_lat")
                min_lon = rec.get("min_long")
                max_lon = rec.get("max_long")
                if all(v is not None for v in (min_lat, max_lat, min_lon, max_lon)):
                    lat1, lat2 = float(min_lat), float(max_lat)
                    lon1, lon2 = float(min_lon), float(max_lon)
                    if lat1 != lat2 and lon1 != lon2:
                        return {
                            "type": "Polygon",
                            "coordinates": [[
                                [lon1, lat1],
                                [lon2, lat1],
                                [lon2, lat2],
                                [lon1, lat2],
                                [lon1, lat1],
                            ]],
                        }, "sachet_geoserver_bbox"
                centroid_str = rec.get("centroid")
                if centroid_str and "," in str(centroid_str):
                    lon_s, lat_s = str(centroid_str).split(",", 1)
                    return _point_circle_geojson(float(lat_s), float(lon_s), radius_km=5.0), "sachet_geoserver_centroid"
    except Exception:
        pass

    # Tier 4b: FetchPolygonXMLFile endpoint
    try:
        r = await client.get(
            f"{SACHET_BASE_URL}{POLYGON_XML_PATH}",
            params={"identifier": alert["rss_guid"]},
            timeout=6.0,
        )
        if r.status_code == 200 and "<polygon>" in r.text:
            m = re.search(r"<polygon>([\s\S]*?)</polygon>", r.text)
            if m:
                coords = _parse_polygon_string(m.group(1))
                poly = _coords_to_geojson_polygon(coords)
                if poly:
                    return poly, "sachet_polygon_xml"
    except Exception:
        pass

    return None, "none"


_SUPERSEDED_GUID_CACHE: set[str] = set()


async def _get_with_retry(
    client: httpx.AsyncClient,
    url: str,
    params: dict[str, Any] | None = None,
    retries: int = 3,
) -> httpx.Response:
    last_exc: Exception | None = None
    for attempt in range(retries):
        try:
            extra_headers = {"Connection": "close"} if attempt > 0 else None
            return await client.get(url, params=params, headers=extra_headers)
        except Exception as exc:
            last_exc = exc
            await asyncio.sleep(0.3 * (attempt + 1))
    raise last_exc  # type: ignore[misc]


async def _fetch_existing_alerts_state(
    db: AsyncSession,
) -> tuple[set[str], set[str], dict[str, list[dict[str, Any]]]]:
    """
    Return `(raw_identifiers, numeric_guids, existing_by_state)` currently stored
    in `sachet_alerts` so subsequent runs never insert an older revision of an
    alert whose newer revision is already in the database.
    """
    res = await db.execute(
        text(
            """
            SELECT identifier, state, category, COALESCE(event_name, event) AS event_name,
                   area_desc, district_codes, references_id, sent, effective
            FROM sachet_alerts
            """
        )
    )
    raw_ids: set[str] = set()
    num_ids: set[str] = set()
    by_state: dict[str, list[dict[str, Any]]] = {}

    for row in res.mappings().all():
        ident = row["identifier"]
        if not ident:
            continue
        raw_ids.add(ident)
        num_id = _extract_numeric_guid(ident)
        if num_id:
            num_ids.add(num_id)

        st = (row["state"] or "").lower().strip()
        if not st:
            continue
        sent_dt = row["sent"]
        if sent_dt and sent_dt.tzinfo is None:
            sent_dt = sent_dt.replace(tzinfo=timezone.utc)
        eff_dt = row["effective"]
        if eff_dt and eff_dt.tzinfo is None:
            eff_dt = eff_dt.replace(tzinfo=timezone.utc)

        by_state.setdefault(st, []).append({
            "is_existing_db": True,
            "identifier": ident,
            "numeric_guid": num_id,
            "state": st,
            "category": row["category"] or "Met",
            "event_name": row["event_name"] or "",
            "area_desc": row["area_desc"],
            "district_codes": list(row["district_codes"] or []),
            "references": row["references_id"],
            "sent": sent_dt,
            "effective": eff_dt,
        })

    return raw_ids, num_ids, by_state


async def run_sachet_ingestion(
    db: AsyncSession,
    states: list[str] | None = None,
) -> dict[str, Any]:
    """
    Main entry point to poll SACHET RSS feeds for all 7 NER states, filter CAP
    categories (`Geo`, `Met`, `Transport`, `Infra`), deduplicate unread revisions
    in-batch (and against existing DB winners), resolve polygons, and write to `sachet_alerts`.
    """
    await ensure_sachet_alerts_schema(db)

    target_states = [s.lower().strip() for s in (states or get_configured_ner_states()) if s.strip()]
    existing_raw_ids, existing_num_ids, existing_by_state = await _fetch_existing_alerts_state(db)

    summary: dict[str, Any] = {
        "status": "success",
        "polled_at": datetime.now(timezone.utc).isoformat(),
        "states_polled": target_states,
        "rss_items_total": 0,
        "category_matched": 0,
        "already_in_db": 0,
        "unread_candidates": 0,
        "superseded_in_batch_dropped": 0,
        "inserted_count": 0,
        "per_state": {},
        "dropped_alerts": [],
        "inserted_alerts": [],
    }

    headers = {
        "User-Agent": "PRAVAAH-NER-Disaster-Intelligence/2.0 (+https://sachet.ndma.gov.in)",
        "Accept": "application/xml, text/xml, */*",
    }

    async with httpx.AsyncClient(headers=headers, follow_redirects=True, timeout=15.0) as client:
        for state in target_states:
            state_stats = {
                "rss_items": 0,
                "category_matched": 0,
                "already_in_db": 0,
                "unread_fetched": 0,
                "superseded_dropped": 0,
                "inserted": 0,
            }
            rss_url = f"{SACHET_BASE_URL}{RSS_PATH_TEMPLATE.format(state=state)}"
            try:
                rss_resp = await _get_with_retry(client, rss_url)
                if rss_resp.status_code != 200:
                    logger.warning("SACHET RSS HTTP %d for state=%s", rss_resp.status_code, state)
                    state_stats["error"] = f"HTTP {rss_resp.status_code}"
                    summary["per_state"][state] = state_stats
                    continue
            except Exception as exc:
                logger.error("SACHET RSS request failed for state=%s: %s", state, exc)
                state_stats["error"] = str(exc)
                summary["per_state"][state] = state_stats
                continue

            rss_items = parse_rss_items(rss_resp.text, state=state)
            state_stats["rss_items"] = len(rss_items)
            summary["rss_items_total"] += len(rss_items)

            # Stage 1: Filter by relevant CAP category at RSS level
            cat_items = [
                it for it in rss_items
                if not it["rss_category"] or it["rss_category"].lower() in RELEVANT_CATEGORIES
            ]
            state_stats["category_matched"] = len(cat_items)
            summary["category_matched"] += len(cat_items)

            # Stage 2: Filter out items already in `sachet_alerts` or known superseded
            unread_rss_items: list[dict[str, Any]] = []
            for it in cat_items:
                if (
                    it["rss_guid"] in existing_raw_ids
                    or (it["numeric_guid"] and it["numeric_guid"] in existing_num_ids)
                    or it["rss_guid"] in _SUPERSEDED_GUID_CACHE
                    or (it["numeric_guid"] and it["numeric_guid"] in _SUPERSEDED_GUID_CACHE)
                ):
                    state_stats["already_in_db"] += 1
                    summary["already_in_db"] += 1
                else:
                    unread_rss_items.append(it)

            if not unread_rss_items:
                summary["per_state"][state] = state_stats
                continue

            # Stage 3: Fetch full CAP XML for unread items in this state
            parsed_unread: list[dict[str, Any]] = []
            for it in unread_rss_items:
                try:
                    cap_resp = await _get_with_retry(
                        client,
                        f"{SACHET_BASE_URL}{CAP_XML_PATH}",
                        params={"identifier": it["rss_guid"]},
                    )
                    if cap_resp.status_code != 200:
                        continue
                    parsed = parse_cap_xml(cap_resp.text, it)
                    if not parsed:
                        continue
                    # Stage 2b: Verify CAP <info><category>
                    if parsed["category"].lower() not in RELEVANT_CATEGORIES:
                        continue
                    # Check if full CAP identifier is already in DB
                    if parsed["identifier"] in existing_raw_ids:
                        state_stats["already_in_db"] += 1
                        summary["already_in_db"] += 1
                        continue
                    parsed_unread.append(parsed)
                except Exception as exc:
                    logger.warning("Failed fetching CAP XML for guid=%s: %s", it["rss_guid"], exc)

            state_stats["unread_fetched"] = len(parsed_unread)
            summary["unread_candidates"] += len(parsed_unread)

            # Stage 4: In-Batch Deduplication (preserve only most recent version of same alert,
            # comparing unread items both within the batch and against existing DB rows for this state)
            combined_pool = parsed_unread + existing_by_state.get(state, [])
            all_winners, all_dropped = deduplicate_unread_batch(combined_pool)
            winners = [w for w in all_winners if not w.get("is_existing_db")]
            unread_ids = {u["identifier"] for u in parsed_unread}
            dropped = [d for d in all_dropped if d["identifier"] in unread_ids]
            for u in parsed_unread:
                if any(d["identifier"] == u["identifier"] for d in dropped):
                    _SUPERSEDED_GUID_CACHE.add(u["rss_guid"])
                    if u.get("numeric_guid"):
                        _SUPERSEDED_GUID_CACHE.add(u["numeric_guid"])
                    _SUPERSEDED_GUID_CACHE.add(u["identifier"])

            state_stats["superseded_dropped"] = len(dropped)
            summary["superseded_in_batch_dropped"] += len(dropped)
            summary["dropped_alerts"].extend(dropped)

            # Stage 5: Resolve polygon & insert winners into `sachet_alerts`
            for alert in winners:
                geojson_poly, poly_source = await _resolve_alert_polygon(client, db, alert)
                alert_id = await insert_sachet_alert(
                    db=db,
                    identifier=alert["identifier"],
                    event=alert["event_name"],
                    event_name=alert["event_name"],
                    category=alert["category"],
                    severity=alert["severity"],
                    certainty=alert["certainty"],
                    urgency=alert["urgency"],
                    headline=alert["headline"],
                    description=alert["description"],
                    area_desc=alert["area_desc"],
                    state=alert["state"],
                    references_id=alert["references"],
                    geojson=geojson_poly,
                    district_codes=alert["district_codes"],
                    sent=alert["sent"],
                    effective=alert["effective"],
                    onset=alert["onset"],
                    expires=alert["expires"],
                )
                existing_raw_ids.add(alert["identifier"])
                if alert["numeric_guid"]:
                    existing_num_ids.add(alert["numeric_guid"])

                state_stats["inserted"] += 1
                summary["inserted_count"] += 1
                summary["inserted_alerts"].append({
                    "alert_id": alert_id,
                    "state": alert["state"],
                    "identifier": alert["identifier"],
                    "category": alert["category"],
                    "event_name": alert["event_name"],
                    "urgency": alert["urgency"],
                    "severity": alert["severity"],
                    "certainty": alert["certainty"],
                    "effective": alert["effective"].isoformat() if alert["effective"] else None,
                    "onset": alert["onset"].isoformat() if alert["onset"] else None,
                    "expires": alert["expires"].isoformat() if alert["expires"] else None,
                    "area_desc": alert["area_desc"],
                    "polygon_source": poly_source,
                })

            summary["per_state"][state] = state_stats

    return summary


# ---------------------------------------------------------------------------
# Method B: Live Scheduler Telemetry Registry
# ---------------------------------------------------------------------------

_ACTIVE_SCHEDULER: Any = None

def is_master_scheduler_default_enabled() -> bool:
    """
    Check `SCHEDULER_ENABLED` in `.env` (default `true`).
    If set to `false`, the master scheduler starts in the OFF (paused) state on boot.
    """
    raw = os.environ.get("SCHEDULER_ENABLED", "true").strip().lower()
    return raw not in {"false", "0", "no", "off"}


_MASTER_SCHEDULER_ENABLED: bool = is_master_scheduler_default_enabled()

_JOB_TELEMETRY: dict[str, dict[str, Any]] = {
    "sachet_ingestion": {
        "job_id": "sachet_ingestion",
        "description": "SACHET CAP RSS feed ingestion for all 7 NER states",
        "interval_minutes": int(os.environ.get("SACHET_POLL_INTERVAL_MINUTES", "15")),
        "run_count": 0,
        "scheduled_run_count": 0,
        "manual_run_count": 0,
        "last_run_at": None,
        "last_trigger": None,
        "last_status": "never_run",
        "last_result": None,
        "last_error": None,
        "history": [],
    },
    "disruption_decay": {
        "job_id": "disruption_decay",
        "description": "Exponential alpha recovery sweep for active disruptions",
        "interval_minutes": 15,
        "run_count": 0,
        "scheduled_run_count": 0,
        "manual_run_count": 0,
        "last_run_at": None,
        "last_trigger": None,
        "last_status": "never_run",
        "last_result": None,
        "last_error": None,
        "history": [],
    },
    "district_connectivity": {
        "job_id": "district_connectivity",
        "description": "District external & internal connectivity matrix calculation",
        "interval_minutes": 30,
        "run_count": 0,
        "scheduled_run_count": 0,
        "manual_run_count": 0,
        "last_run_at": None,
        "last_trigger": None,
        "last_status": "never_run",
        "last_result": None,
        "last_error": None,
        "history": [],
    },
    "flood_prediction": {
        "job_id": "flood_prediction",
        "description": "XGBoost live flood & disruption risk inference",
        "interval_minutes": 60,
        "run_count": 0,
        "scheduled_run_count": 0,
        "manual_run_count": 0,
        "last_run_at": None,
        "last_trigger": None,
        "last_status": "never_run",
        "last_result": None,
        "last_error": None,
        "history": [],
    },
}


def register_scheduler(scheduler: Any) -> None:
    global _ACTIVE_SCHEDULER
    _ACTIVE_SCHEDULER = scheduler


def set_master_scheduler_state(enabled: bool) -> dict[str, Any]:
    """
    Turn the Master APScheduler ON (`enabled=True`) or OFF (`enabled=False`).
    - When turned OFF: calls `scheduler.pause()`, freezing all background jobs.
    - When turned ON: calls `scheduler.resume()` and schedules immediate catch-up
      ticks so all jobs resume seamlessly as if they had been running continuously.
    """
    global _MASTER_SCHEDULER_ENABLED
    _MASTER_SCHEDULER_ENABLED = bool(enabled)
    now_utc = datetime.now(timezone.utc)

    if _ACTIVE_SCHEDULER is not None:
        if enabled:
            _ACTIVE_SCHEDULER.resume()
            for job in _ACTIVE_SCHEDULER.get_jobs():
                job.modify(next_run_time=now_utc)
        else:
            _ACTIVE_SCHEDULER.pause()

    return get_scheduler_status()


def record_job_run(
    job_id: str,
    status: str,
    result: dict[str, Any] | None = None,
    error: str | None = None,
    trigger: str = "scheduled",
) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    entry = _JOB_TELEMETRY.setdefault(
        job_id,
        {
            "job_id": job_id,
            "description": job_id,
            "interval_minutes": None,
            "run_count": 0,
            "scheduled_run_count": 0,
            "manual_run_count": 0,
            "last_run_at": None,
            "last_trigger": None,
            "last_status": "never_run",
            "last_result": None,
            "last_error": None,
            "history": [],
        },
    )
    entry["run_count"] += 1
    if trigger == "scheduled":
        entry["scheduled_run_count"] += 1
    else:
        entry["manual_run_count"] += 1
    entry["last_run_at"] = now_iso
    entry["last_trigger"] = trigger
    entry["last_status"] = status
    entry["last_error"] = error

    compact_result = result
    if isinstance(result, dict) and job_id == "sachet_ingestion":
        compact_result = {
            "states_polled": result.get("states_polled"),
            "rss_items_total": result.get("rss_items_total"),
            "category_matched": result.get("category_matched"),
            "already_in_db": result.get("already_in_db"),
            "unread_candidates": result.get("unread_candidates"),
            "superseded_in_batch_dropped": result.get("superseded_in_batch_dropped"),
            "inserted_count": result.get("inserted_count"),
        }
    entry["last_result"] = compact_result

    entry["history"].insert(
        0,
        {
            "run_number": entry["run_count"],
            "ran_at": now_iso,
            "trigger": trigger,
            "status": status,
            "summary": compact_result,
            "error": error,
        },
    )
    entry["history"] = entry["history"][:10]


def get_scheduler_status() -> dict[str, Any]:
    """
    Return live Master APScheduler state ("ON" / "OFF") + execution telemetry for all jobs.
    """
    # APScheduler state: 0=STATE_STOPPED, 1=STATE_RUNNING, 2=STATE_PAUSED
    sched_state_code = getattr(_ACTIVE_SCHEDULER, "state", None) if _ACTIVE_SCHEDULER else None
    if sched_state_code == 1:
        master_enabled = True
    elif sched_state_code == 2:
        master_enabled = False
    else:
        master_enabled = _MASTER_SCHEDULER_ENABLED

    jobs_out: dict[str, Any] = {}
    for job_id, meta in _JOB_TELEMETRY.items():
        next_run_iso = None
        if _ACTIVE_SCHEDULER is not None and master_enabled:
            try:
                job = _ACTIVE_SCHEDULER.get_job(job_id)
                if job and getattr(job, "next_run_time", None):
                    next_run_iso = job.next_run_time.isoformat()
            except Exception:
                pass
        jobs_out[job_id] = {
            **meta,
            "next_run_at": next_run_iso,
        }

    return {
        "master_scheduler_state": "ON" if master_enabled else "OFF",
        "enabled": master_enabled,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "sachet_ingestion": jobs_out.get("sachet_ingestion"),
        "all_jobs": jobs_out,
    }


async def _cli_main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
    async with SessionLocal() as db:
        result = await run_sachet_ingestion(db)
        print(json.dumps(result, indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(_cli_main())

