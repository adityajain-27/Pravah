import prisma from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import * as osrmClient from "../../integrations/osrm/osrm.client.js";
import * as repo from "./routing.repository.js";

function presentGeom(geoJsonString) {
  return geoJsonString ? JSON.parse(geoJsonString) : null;
}

// docs/SERVER_PLAN.md §8.6 — the crux. OSRM/router/ is the fast path
// (~10ms, but speeds are only as fresh as the last osrm-customize run and
// it doesn't know bridge_load_rating_t). pgRouting is the freshness patch,
// reading segment_state live. Persisting either way turns "which trips are
// affected by a new disruption" into a fast lookup instead of a live
// re-route on every check (same reasoning as incidents' affected_segment_ids).
export async function findRoute({ origin, destination, vehicle_id, priority = "general" }, user) {
  const vehicle = vehicle_id ? await repo.findVehicleById(vehicle_id) : null;
  if (vehicle_id && !vehicle) throw AppError.notFound("Vehicle not found");

  let osrmResult = null;
  try {
    osrmResult = await osrmClient.route({ origin, destination });
  } catch (err) {
    logger.warn({ err }, "router/ unavailable — falling straight through to pgRouting");
  }

  const bestOsrmRoute = osrmResult?.routes?.[0];
  if (bestOsrmRoute) {
    const nodeIds = (bestOsrmRoute.legs ?? []).flatMap((leg) => leg.annotation?.nodes ?? []);
    const segmentIds = await repo.matchOsmNodesToSegments(nodeIds);
    const violations = await repo.checkViolations(segmentIds, vehicle);

    if (violations.length === 0) {
      return persist({
        origin, destination, priority, user,
        engine: "osrm",
        distance_km: bestOsrmRoute.distance != null ? bestOsrmRoute.distance / 1000 : null,
        duration_s: bestOsrmRoute.duration != null ? Math.round(bestOsrmRoute.duration) : null,
        geometry: bestOsrmRoute.geometry ?? null,
        warning: null,
        blocked_segments: [],
      });
    }
    logger.info({ violations: violations.length }, "router/ route rejected by post-validation, falling through to pgRouting");
  }

  // Freshness patch — live cost from segment_state, per-vehicle bridge check.
  const pg = await prisma.$transaction((tx) =>
    repo.dijkstraWithLiveCost(tx, {
      originLon: origin.lng, originLat: origin.lat,
      destLon: destination.lng, destLat: destination.lat,
      gvwTonnes: vehicle?.gvw_tonnes ? Number(vehicle.gvw_tonnes) : null,
    }),
  );

  if (!pg.path.length) {
    throw new AppError(422, "NO_SAFE_ROUTE", "No route exists between these points");
  }

  // All remaining options may still cross a confirmed blockage — return a
  // route anyway with a warning (Plan.md §7.2: degrading gracefully beats
  // erroring out).
  const blocked = await repo.findBlockedOnPath(pg.path);
  return persist({
    origin, destination, priority, user,
    engine: "pgrouting",
    distance_km: null,
    duration_s: pg.duration_s,
    geometry: null, // pgRouting path is a segment_id list, not a ready LineString — no cheap geometry to persist without an extra ST_LineMerge query
    warning: blocked.length ? "NO_SAFE_ROUTE" : null,
    blocked_segments: blocked,
  });
}

async function persist({ origin, destination, priority, user, engine, distance_km, duration_s, geometry, warning, blocked_segments }) {
  const request_id = await prisma.$transaction(async (tx) => {
    const id = await repo.createRequest(tx, {
      user_id: user?.id ?? null,
      origin, destination, priority, engine, distance_km, duration_s,
    });
    if (geometry) await repo.addGeometry(tx, id, geometry);
    return id;
  });

  return {
    request_id,
    engine,
    distance_km,
    duration_s,
    geometry: geometry ?? null,
    warning,
    blocked_segments,
  };
}

export async function getRequestById(request_id) {
  const request = await repo.findRequestById(request_id);
  if (!request) throw AppError.notFound("Route request not found");

  return {
    ...request,
    origin: presentGeom(request.origin),
    destination: presentGeom(request.destination),
    geometries: request.geometries.map((g) => ({ ...g, geom: presentGeom(g.geom) })),
  };
}
