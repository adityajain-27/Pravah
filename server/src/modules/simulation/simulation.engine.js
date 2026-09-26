import { logger } from "../../config/logger.js";
import { recordPing } from "../gps/gps.service.js";
import { clearLatestLocation } from "../../integrations/redis/redis.gps.js";
import * as repo from "./simulation.repository.js";

// Per-trip timers — unlike the singleton pollers elsewhere in this codebase
// (data_ingestion/poller.js, alerts/government-alert.poller.js,
// notifications/dispatch.worker.js), a demo can run several trips'
// simulations concurrently, so this needs one entry per trip_id rather than
// one process-wide timer.
const sims = new Map(); // trip_id -> { timer, walk, index, vehicle_id, driver_id, usingCurrentRoute, params }

function haversineM(lon1, lat1, lon2, lat2) {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlambda = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dlambda / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

// Resamples a GeoJSON coordinate list into fixed-time-step points at
// speed_kmh — same algorithm as scripts/simulate_gps.py#build_walk, so a
// sim started from the dashboard walks identically to one started from the
// terminal.
function buildWalk(coords, speedKmh, intervalS) {
  const stepM = ((speedKmh * 1000) / 3600) * intervalS;
  const points = [coords[0]];
  let distSincePoint = 0;

  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1];
    const [lon2, lat2] = coords[i];
    const segLen = haversineM(lon1, lat1, lon2, lat2);
    if (segLen === 0) continue;

    let pos = 0;
    while (distSincePoint + (segLen - pos) >= stepM) {
      const remaining = stepM - distSincePoint;
      const frac = Math.min(1, (pos + remaining) / segLen);
      points.push([lon1 + (lon2 - lon1) * frac, lat1 + (lat2 - lat1) * frac]);
      pos += remaining;
      distSincePoint = 0;
    }
    distSincePoint += segLen - pos;
  }

  const last = points[points.length - 1];
  const lastCoord = coords[coords.length - 1];
  if (last[0] !== lastCoord[0] || last[1] !== lastCoord[1]) points.push(lastCoord);
  return points;
}

async function loadRoute(trip_id) {
  const row = await repo.findTripRoute(trip_id);
  if (!row) return null;
  const currentGeom = row.current_route_geom ? JSON.parse(row.current_route_geom) : null;
  const plannedGeom = row.planned_route_geom ? JSON.parse(row.planned_route_geom) : null;
  const geom = currentGeom ?? plannedGeom;
  if (!geom?.coordinates?.length) return null;
  return {
    vehicle_id: row.vehicle_id,
    driver_id: row.driver_id,
    coords: geom.coordinates,
    usingCurrentRoute: geom === currentGeom,
    // Raw column value, not the parsed geometry — cheap identity check so
    // tick() can tell "a NEW reroute landed" apart from "still on the same
    // current_route_geom I already switched to", without diffing coordinate
    // arrays every tick.
    currentRouteRaw: row.current_route_geom,
  };
}

async function tick(trip_id) {
  const sim = sims.get(trip_id);
  if (!sim) return;

  // Re-check for a mid-drive reroute before advancing — same reasoning as
  // the Python script's --reroute-check-every: incidents.service.js can
  // rewrite current_route_geom at any point, including a SECOND or THIRD
  // time on a truck that's already been rerouted once. Comparing against
  // sim.currentRouteRaw (not the one-time usingCurrentRoute flag this used
  // to gate on) means every fresh current_route_geom gets picked up, not
  // just the first — a truck driving through disruption #2 after already
  // bending around disruption #1 previously kept walking the FIRST
  // reroute's path forever, since usingCurrentRoute was already true and
  // this check never ran again.
  const fresh = await loadRoute(trip_id).catch((err) => {
    logger.error({ err, trip_id }, "simulation reroute check failed");
    return null;
  });
  if (fresh?.currentRouteRaw && fresh.currentRouteRaw !== sim.currentRouteRaw) {
    sim.walk = buildWalk(fresh.coords, sim.params.speed_kmh, sim.params.interval_s);
    sim.index = 0;
    sim.usingCurrentRoute = true;
    sim.currentRouteRaw = fresh.currentRouteRaw;
    logger.info({ trip_id }, "simulation detected reroute — switched to latest current_route_geom");
  }

  const [lon, lat] = sim.walk[sim.index];
  const atEnd = sim.index === sim.walk.length - 1;
  const event_type = atEnd && !sim.params.loop ? "delivered" : "moving";

  try {
    await recordPing(
      {
        vehicle_id: sim.vehicle_id,
        trip_id,
        ts: new Date(),
        lat,
        lng: lon,
        speed_kmh: sim.params.speed_kmh,
        event_type,
      },
      // Impersonating the driver here 403s: gps.service.js#assertCanIngest
      // requires vehicle.current_driver_id === requester.id, and trip
      // assignment (deliveries.repository.js#create) only ever sets
      // trip.driver_id, never current_driver_id on the vehicle. Any
      // non-driver role skips that ownership check entirely — "admin" is
      // also what simulation.routes.js already requires to start this.
      { id: "simulation-engine", role: "admin" },
    );
    sim.pingCount += 1;
  } catch (err) {
    sim.failCount += 1;
    logger.error({ err, trip_id }, "simulation ping failed");
  }

  if (atEnd) {
    if (sim.params.loop) {
      sim.index = 0;
    } else {
      stopSimulation(trip_id);
    }
    return;
  }
  sim.index += 1;
}

export async function startSimulation(trip_id, params) {
  if (sims.has(trip_id)) throw new Error("Simulation already running for this trip");

  const route = await loadRoute(trip_id);
  if (!route) throw new Error("Trip has no route geometry to simulate");
  if (!route.vehicle_id || !route.driver_id) {
    throw new Error("Trip has no assigned vehicle/driver to simulate");
  }

  const walk = buildWalk(route.coords, params.speed_kmh, params.interval_s);
  const sim = {
    timer: null,
    walk,
    index: 0,
    pingCount: 0,
    failCount: 0,
    vehicle_id: route.vehicle_id,
    driver_id: route.driver_id,
    usingCurrentRoute: route.usingCurrentRoute,
    currentRouteRaw: route.currentRouteRaw,
    params,
  };
  sims.set(trip_id, sim);
  sim.timer = setInterval(() => tick(trip_id), params.interval_s * 1000);
  logger.info({ trip_id, params, points: walk.length }, "simulation started");
  return getStatus(trip_id);
}

export function stopSimulation(trip_id) {
  const sim = sims.get(trip_id);
  if (!sim) return false;
  clearInterval(sim.timer);
  sim.timer = null;
  return true;
}

export async function resetSimulation(trip_id) {
  const sim = sims.get(trip_id);
  stopSimulation(trip_id);
  sims.delete(trip_id);
  await repo.deletePingsForTrip(trip_id);
  // Fall back to a fresh lookup when nothing was running in memory (e.g.
  // reset called after a server restart) — still need the vehicle_id to
  // clear its cached last-known position.
  const vehicle_id = sim?.vehicle_id ?? (await repo.findTripRoute(trip_id))?.vehicle_id;
  if (vehicle_id) await clearLatestLocation(vehicle_id);
  return true;
}

export function getStatus(trip_id) {
  const sim = sims.get(trip_id);
  if (!sim) return { running: false };
  return {
    running: sim.timer != null,
    ping_count: sim.pingCount,
    fail_count: sim.failCount,
    current_index: sim.index,
    total_points: sim.walk.length,
    using_current_route: sim.usingCurrentRoute,
    speed_kmh: sim.params.speed_kmh,
    interval_s: sim.params.interval_s,
    loop: sim.params.loop,
  };
}

// Wired into server.js's SIGTERM handler — a demo left running shouldn't
// leave dangling timers after the process is told to shut down.
export function stopAllSimulations() {
  for (const trip_id of sims.keys()) stopSimulation(trip_id);
}
