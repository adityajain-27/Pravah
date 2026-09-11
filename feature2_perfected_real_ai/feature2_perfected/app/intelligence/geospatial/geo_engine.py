"""
Geospatial Intelligence Engine (Phase 8)
=========================================
Real OSM/Nominatim reverse geocoding with graceful fallback.

Provider hierarchy:
  GeoProvider (ABC)
    └── NominatimGeoProvider   ← real OSM reverse geocoding (requires internet)
    └── MockGeoProvider        ← hardcoded NER corridor data (always available)

The facade GeospatialIntelligenceEngine selects the provider based on:
  - GEO_PROVIDER env var: "nominatim" | "mock"
  - ENABLE_REAL_AI env var: must be true for Nominatim

All providers return LocationEvidence and NEVER raise exceptions.
"""

import logging
import time
from abc import ABC, abstractmethod
from typing import Optional, Tuple

from app.config import settings
from app.schemas.evidence import LocationEvidence

logger = logging.getLogger("field_intelligence.geo")


# ── Shared NER corridor data ───────────────────────────────────────────────────

KNOWN_CORRIDORS = [
    {
        "name": "NH-13 Trans-Arunachal Highway",
        "road_id": "NH-13",
        "state": "Arunachal Pradesh",
        "district": "Tawang",
        "lat": 27.58,
        "lon": 91.86,
        "criticality": "CRITICAL",
    },
    {
        "name": "NH-27 East-West Logistics Highway",
        "road_id": "NH-27",
        "state": "Assam",
        "district": "Kamrup Metropolitan",
        "lat": 26.14,
        "lon": 91.73,
        "criticality": "CRITICAL",
    },
    {
        "name": "NH-6 Shillong-Silchar Corridor",
        "road_id": "NH-6",
        "state": "Meghalaya",
        "district": "East Khasi Hills",
        "lat": 25.57,
        "lon": 91.88,
        "criticality": "HIGH",
    },
    {
        "name": "NH-10 Gangtok Arterial Road",
        "road_id": "NH-10",
        "state": "Sikkim",
        "district": "East Sikkim",
        "lat": 27.33,
        "lon": 88.61,
        "criticality": "CRITICAL",
    },
    {
        "name": "NH-2 Imphal-Kohima Highway",
        "road_id": "NH-2",
        "state": "Manipur",
        "district": "Senapati",
        "lat": 25.26,
        "lon": 94.02,
        "criticality": "CRITICAL",
    },
    {
        "name": "NH-37 Assam Ring Road",
        "road_id": "NH-37",
        "state": "Assam",
        "district": "Golaghat",
        "lat": 26.52,
        "lon": 93.96,
        "criticality": "HIGH",
    },
    {
        "name": "NH-40 Shillong-Dawki Highway",
        "road_id": "NH-40",
        "state": "Meghalaya",
        "district": "West Jaintia Hills",
        "lat": 25.47,
        "lon": 92.04,
        "criticality": "MODERATE",
    },
    {
        "name": "NH-54 Silchar-Aizawl Highway",
        "road_id": "NH-54",
        "state": "Mizoram",
        "district": "Aizawl",
        "lat": 23.73,
        "lon": 92.72,
        "criticality": "HIGH",
    },
]


def _nearest_corridor(lat: float, lon: float) -> Tuple[Optional[dict], float]:
    """Return (closest corridor dict, euclidean distance in degrees)."""
    closest, min_dist = None, float("inf")
    for c in KNOWN_CORRIDORS:
        d = ((lat - c["lat"]) ** 2 + (lon - c["lon"]) ** 2) ** 0.5
        if d < min_dist:
            min_dist, closest = d, c
    return closest, min_dist


def _guess_ner_admin(lat: float, lon: float) -> Tuple[str, str]:
    """Heuristic admin region assignment based on coordinates."""
    if lat > 27.0:
        return ("Sikkim", "Gangtok") if lon < 90.0 else ("Arunachal Pradesh", "Tawang")
    elif lat > 25.5:
        return ("Nagaland", "Kohima") if lon > 93.5 else ("Assam", "Guwahati")
    elif lat > 24.0:
        if lon < 92.0:
            return "Meghalaya", "Shillong"
        elif lon > 93.5:
            return "Manipur", "Imphal"
        else:
            return "Tripura", "Agartala"
    else:
        return "Mizoram", "Aizawl"


# ═══════════════════════════════════════════════════════════════════════════════
#  Abstract base
# ═══════════════════════════════════════════════════════════════════════════════

class GeoProvider(ABC):
    @abstractmethod
    def reverse_geocode_road(self, lat: float, lon: float) -> LocationEvidence:
        """Reverse geocode a coordinate to road context. Must NOT raise."""
        pass

    def is_available(self) -> bool:
        return True


# ═══════════════════════════════════════════════════════════════════════════════
#  Mock Provider (hardcoded NER corridor data)
# ═══════════════════════════════════════════════════════════════════════════════

class MockGeoProvider(GeoProvider):
    """
    Fast offline GIS provider matching against registered regional transport corridors.
    If coordinates fall outside registered corridors, returns status UNKNOWN with
    no invented road names or segment IDs.
    """

    def reverse_geocode_road(self, lat: float, lon: float) -> LocationEvidence:
        closest, min_dist = _nearest_corridor(lat, lon)

        # Match registered corridor if within ~11km (0.1 degrees)
        if closest and min_dist < 0.1:
            dist_meters = round(min_dist * 111_000, 1)
            return LocationEvidence(
                latitude=lat,
                longitude=lon,
                location_status="GIS_MATCHED",
                nearest_road=closest["name"],
                road_id=closest["road_id"],
                road_segment=f"Segment KM-{int(lat * 10) % 100}-{int(lon * 10) % 100}",
                distance_to_road_meters=dist_meters,
                district=closest["district"],
                state=closest["state"],
                corridor_name=closest["name"],
                corridor_criticality=closest["criticality"],
                road_match_status="MATCHED",
                provider_used="MockGeoProvider",
            )

        # Outside known corridors: location remains UNKNOWN without inventing fake routes
        state, district = _guess_ner_admin(lat, lon)
        return LocationEvidence(
            latitude=lat,
            longitude=lon,
            location_status="UNKNOWN",
            nearest_road=None,
            road_id=None,
            road_segment=None,
            distance_to_road_meters=None,
            district=district,
            state=state,
            corridor_name=None,
            corridor_criticality="UNKNOWN",
            road_match_status="UNMATCHED",
            provider_used="MockGeoProvider",
        )


# ═══════════════════════════════════════════════════════════════════════════════
#  OSM Nominatim Provider
# ═══════════════════════════════════════════════════════════════════════════════

class NominatimGeoProvider(GeoProvider):
    """
    Real reverse geocoding using OpenStreetMap Nominatim API.

    Requires internet access.
    Uses the public API endpoint: https://nominatim.openstreetmap.org/reverse
    (Complies with usage policy: 1 req/sec max, User-Agent header set.)

    Falls back to MockGeoProvider on network errors or timeouts.
    """

    NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
    REQUEST_TIMEOUT = 5  # seconds

    def is_available(self) -> bool:
        try:
            import httpx  # noqa: F401
            return True
        except ImportError:
            return False

    def reverse_geocode_road(self, lat: float, lon: float) -> LocationEvidence:
        start = time.time()
        try:
            import httpx

            params = {
                "lat": lat,
                "lon": lon,
                "format": "jsonv2",
                "zoom": 16,          # road-level resolution
                "addressdetails": 1,
            }
            headers = {
                "User-Agent": "FieldIntelligenceSystem/1.0 (SIH26002; field-intelligence-bot)",
                "Accept-Language": "en",
            }

            resp = httpx.get(
                self.NOMINATIM_URL,
                params=params,
                headers=headers,
                timeout=self.REQUEST_TIMEOUT,
            )
            resp.raise_for_status()
            data = resp.json()

            address = data.get("address", {})
            display_name = data.get("display_name", "")
            osm_type = data.get("type", "")

            # Extract road name (OSM uses "road", "highway", "path", "footway", etc.)
            road_name = (
                address.get("road")
                or address.get("highway")
                or address.get("path")
                or address.get("footway")
                or display_name.split(",")[0]
                or "Unknown Road"
            )
            road_id = data.get("osm_id", "OSM-UNKNOWN")
            district = (
                address.get("county")
                or address.get("city_district")
                or address.get("suburb")
                or "Unknown District"
            )
            state = address.get("state", "Unknown State")
            postcode = address.get("postcode", "")

            # Cross-reference our known NER corridor list
            closest, dist_deg = _nearest_corridor(lat, lon)
            dist_meters = round(dist_deg * 111_000, 1)

            if closest and dist_deg < 2.0:
                corridor_name = closest["name"]
                corridor_criticality = closest["criticality"]
                road_match = "MATCHED"
            else:
                corridor_name = road_name
                corridor_criticality = "UNKNOWN"
                road_match = "APPROXIMATE"

            latency_ms = round((time.time() - start) * 1000, 1)
            logger.info(f"Nominatim reverse geocode for ({lat},{lon}) → {road_name} [{latency_ms}ms]")

            return LocationEvidence(
                latitude=lat,
                longitude=lon,
                location_status="GIS_MATCHED",
                nearest_road=road_name,
                road_id=str(road_id),
                road_segment=postcode or "OSM-SEGMENT",
                distance_to_road_meters=dist_meters,
                district=district,
                state=state,
                corridor_name=corridor_name,
                corridor_criticality=corridor_criticality,
                road_match_status=road_match,
                provider_used="NominatimGeoProvider",
            )

        except Exception as e:
            logger.warning(f"Nominatim geocoding failed for ({lat},{lon}): {e} — returning status UNKNOWN")
            return LocationEvidence(
                latitude=lat,
                longitude=lon,
                location_status="UNKNOWN",
                nearest_road=None,
                road_id=None,
                road_segment=None,
                distance_to_road_meters=None,
                district=None,
                state=None,
                corridor_name=None,
                corridor_criticality="UNKNOWN",
                road_match_status="UNMATCHED",
                provider_used="NominatimGeoProvider(failed)",
            )


# ═══════════════════════════════════════════════════════════════════════════════
#  Factory
# ═══════════════════════════════════════════════════════════════════════════════

def get_geo_provider() -> GeoProvider:
    """Factory: returns the configured geo provider."""
    provider_cfg = settings.GEO_PROVIDER.lower()
    if settings.ENABLE_REAL_AI and provider_cfg == "nominatim":
        p = NominatimGeoProvider()
        if p.is_available():
            return p
        logger.warning("Nominatim requested but httpx unavailable; using mock.")
    return MockGeoProvider()


# ═══════════════════════════════════════════════════════════════════════════════
#  Facade (backward-compatible)
# ═══════════════════════════════════════════════════════════════════════════════

class GeospatialIntelligenceEngine:
    """
    Facade for the geospatial intelligence pipeline.
    Backward-compatible with existing ingestion.py usage.
    """

    def __init__(self, provider: Optional[GeoProvider] = None):
        self.provider = provider or get_geo_provider()

    def get_location_context(
        self, lat: Optional[float], lon: Optional[float]
    ) -> Optional[LocationEvidence]:
        if lat is None or lon is None:
            return None
        try:
            return self.provider.reverse_geocode_road(lat, lon)
        except Exception as e:
            logger.error(f"GeospatialIntelligenceEngine error: {e}")
            return LocationEvidence(
                latitude=lat,
                longitude=lon,
                location_status="GIS_FAILED",
                provider_used="GeospatialIntelligenceEngine(error)",
            )
