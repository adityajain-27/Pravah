import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";
import { env } from "../../config/env.js";

// Resolves "who should hear about this alert" — the piece the schema
// comment on Notification.dedupe_hash assumes exists but nothing built
// yet. Three independent audiences, unioned by the caller
// (notification.service.js#fanOutForAlert):
//
//   1. the driver directly on the affected trip, if any (always, any severity)
//   2. staff (admin/state_officer/district_officer/pwd_engineer/logistician)
//      scoped to the alert's zone — state-wide roles always included
//   3. drivers on *other* active trips whose planned route passes within
//      ALERT_PROXIMITY_RADIUS_M of the alert (only for critical/emergency —
//      this is the "reroute before you hit it" case from the README)
//
// Every query here is read-only and best-effort: an empty result just
// means fewer Notification rows get created, never an error.

const STAFF_ROLES = ["admin", "state_officer", "district_officer", "pwd_engineer", "logistician"];
const STATEWIDE_ROLES = ["admin", "state_officer"];

export async function findTripDriver(trip_id) {
  if (trip_id == null) return [];
  const trip = await prisma.trip.findUnique({
    where: { trip_id },
    select: { driver_id: true },
  });
  if (!trip?.driver_id) return [];
  return [trip.driver_id];
}

// Staff for a zone: anyone with district_id === zone_id, plus every
// state-wide role regardless of district (admin/state_officer see
// everything — same convention as middleware/auth.middleware.js#districtScope).
export async function findStaffForZone(zone_id) {
  const users = await prisma.user.findMany({
    where: {
      role: { in: STAFF_ROLES },
      OR: [
        { role: { in: STATEWIDE_ROLES } },
        zone_id != null ? { district_id: zone_id } : {},
      ],
    },
    select: { user_id: true },
  });
  return users.map((u) => u.user_id);
}

// Drivers whose *current* active trip's route geometry passes within
// radiusM of the alert point. current_route_geom is Unsupported() in
// schema.prisma, so this is $queryRaw + ST_DWithin on a geography cast
// (metres, not degrees — see prisma/RAW_SQL_NOTES.md for the geom-vs-
// geography distinction used elsewhere in this repo).
export async function findDriversNearPoint(lat, lng, radiusM = env.ALERT_PROXIMITY_RADIUS_M) {
  if (lat == null || lng == null) return [];

  const rows = await prisma.$queryRaw`
    SELECT DISTINCT t.driver_id
    FROM trips t
    WHERE t.driver_id IS NOT NULL
      AND t.status IN ('assigned', 'in_transit', 'delayed')
      AND t.current_route_geom IS NOT NULL
      AND ST_DWithin(
            t.current_route_geom::geography,
            ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
            ${radiusM}
          )
  `;
  return rows.map((r) => r.driver_id).filter(Boolean);
}

// zone_id for whatever polygon contains this point — used when the ML
// payload only carries lat/lon and not a zone_id directly.
export async function findZoneContainingPoint(lat, lng) {
  if (lat == null || lng == null) return null;
  const rows = await prisma.$queryRaw`
    SELECT zone_id
    FROM administrative_zones
    WHERE level = 'district'
      AND ST_Contains(geom, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326))
    LIMIT 1
  `;
  return rows[0]?.zone_id ?? null;
}

// Builds a PostGIS polygon literal from [[lat, lon], ...] pairs (SACHET's
// FetchPolygonXMLFile order) — note the lat/lon -> lon/lat flip, since
// WKT/PostGIS always takes (X Y) = (lon, lat).
//
// Auto-closes the ring if the source list didn't repeat the first point
// (CAP polygons aren't guaranteed closed the way WKT requires).
function polygonWkt(coords) {
  if (!coords || coords.length < 3) return null;

  const ring = coords.map(([lat, lon]) => `${lon} ${lat}`);
  const [firstLat, firstLon] = coords[0];
  const [lastLat, lastLon] = coords[coords.length - 1];
  if (firstLat !== lastLat || firstLon !== lastLon) {
    ring.push(`${firstLon} ${firstLat}`);
  }

  return `POLYGON((${ring.join(", ")}))`;
}

// zone_id[] for every district whose boundary intersects a given polygon —
// the multi-district counterpart to findZoneContainingPoint(), needed
// because SACHET alerts arrive as an area (a polygon spanning one or more
// districts), not a single point. ST_Intersects (not ST_Contains): an
// alert polygon straddling a district boundary should still count that
// district as affected, even if the polygon doesn't fully enclose it.
export async function findZonesIntersectingPolygon(coords) {
  const wkt = polygonWkt(coords);
  if (!wkt) return [];

  const rows = await prisma.$queryRaw`
    SELECT zone_id
    FROM administrative_zones
    WHERE level = 'district'
      AND ST_Intersects(geom, ST_SetSRID(ST_GeomFromText(${wkt}), 4326))
  `;
  return rows.map((r) => r.zone_id);
}

// Same idea, but matched against SACHET's LGD district geocodes directly —
// used as the fallback path when an alert has no polygon (or the polygon
// fetch failed). AdministrativeZone.source_ref holds the LGD code for
// rows imported with source = 'lgd' (see schema.prisma comment).
export async function findZonesByLgdCodes(lgdCodes) {
  if (!lgdCodes?.length) return [];
  const rows = await prisma.administrativeZone.findMany({
    where: { source: "lgd", source_ref: { in: lgdCodes } },
    select: { zone_id: true },
  });
  return rows.map((r) => r.zone_id);
}

export function uniqueIds(...lists) {
  return [...new Set(lists.flat().filter(Boolean))];
}
