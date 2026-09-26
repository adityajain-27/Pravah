import { AppError } from "../../shared/errors/app.error.js";
import * as repo from "./gps.repository.js";
import { emitGpsUpdate } from "../../integrations/websocket/ws.emitter.js";
import { getLatestLocation, setLatestLocation } from "../../integrations/redis/redis.gps.js";
import { logger } from "../../config/logger.js";

// id is BigInt — doesn't survive JSON.stringify. geom comes back from
// ST_AsGeoJSON as a JSON string; parse it into a real GeoJSON object so API
// consumers don't have to double-decode.
function present(ping) {
  if (!ping) return ping;
  return {
    ...ping,
    id: ping.id.toString(),
    geom: ping.geom ? JSON.parse(ping.geom) : null,
  };
}

function liveLocation(ping, requester) {
  const coordinates = ping.geom?.coordinates ?? [ping.lng, ping.lat];
  return {
    ...ping,
    driver_id: requester.role === "driver" ? requester.id : null,
    latitude: coordinates[1],
    longitude: coordinates[0],
    ts: new Date(ping.ts).toISOString(),
  };
}

function apiLocation(location) {
  return {
    id: location.id,
    trip_id: location.trip_id,
    vehicle_id: location.vehicle_id,
    ts: location.ts,
    speed_kmh: location.speed_kmh,
    event_type: location.event_type,
    geom: location.geom,
  };
}

async function cacheLocation(ping, requester) {
  try {
    return await setLatestLocation(liveLocation(ping, requester));
  } catch (err) {
    // Redis is a hot cache; durable PostgreSQL ingestion must remain successful.
    logger.error({ err, vehicle_id: ping.vehicle_id }, "Unable to update GPS Redis state");
    return false;
  }
}

// A driver may only report/see pings for the vehicle currently assigned to
// them (and, if given, a trip actually assigned to them on that vehicle).
// Any other role bypasses this check (dispatch/officers can see everything).
async function assertCanIngest(requester, vehicle_id, trip_id) {
  if (requester.role !== "driver") return;

  const vehicle = await repo.findVehicle(vehicle_id);
  if (!vehicle || vehicle.current_driver_id !== requester.id) {
    throw AppError.forbidden("Not the assigned driver for this vehicle");
  }

  if (trip_id !== undefined) {
    const trip = await repo.findTrip(trip_id);
    if (!trip || trip.driver_id !== requester.id || trip.vehicle_id !== vehicle_id) {
      throw AppError.forbidden("Not the assigned driver for this trip");
    }
  }
}

export async function recordPing(dto, requester) {
  await assertCanIngest(requester, dto.vehicle_id, dto.trip_id);
  const row = await repo.insertPing(dto);
  const ping = present(row);
  // Fire-and-forget: a dropped realtime frame shouldn't fail the ingest —
  // the row is already durably written above. The WebSocket broadcast is
  // independent of the Redis cache write below — gating it on `accepted`
  // meant a down/misconfigured Redis (e.g. no local Redis in dev) silently
  // killed every live map update while pings kept landing in Postgres
  // fine, which looked like "the truck never moves without a page reload."
  if (ping) {
    await cacheLocation({ ...ping, ...dto, id: ping.id, geom: ping.geom }, requester);
    emitGpsUpdate(ping);
  }
  return ping;
}

export async function recordPings(pings, requester) {
  // Validate ownership against the distinct (vehicle_id, trip_id) pairs
  // in the batch once, rather than per-ping.
  const seen = new Set();
  for (const p of pings) {
    const key = `${p.vehicle_id}:${p.trip_id ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await assertCanIngest(requester, p.vehicle_id, p.trip_id);
  }

  const rows = await repo.insertPings(pings);
  const presented = rows.map(present);
  for (const ping of presented) {
    const input = pings.find((candidate) =>
      candidate.vehicle_id === ping.vehicle_id
      && new Date(candidate.ts).getTime() === new Date(ping.ts).getTime());
    await cacheLocation(input ? { ...ping, ...input, id: ping.id, geom: ping.geom } : ping, requester);
    emitGpsUpdate(ping);
  }
  return presented;
}

export async function getLatestForVehicle(vehicle_id, requester) {
  if (requester.role === "driver") {
    const vehicle = await repo.findVehicle(vehicle_id);
    if (!vehicle || vehicle.current_driver_id !== requester.id) {
      throw AppError.notFound("Vehicle not found");
    }
  }
  const cached = await getLatestLocation(vehicle_id);
  if (cached) return apiLocation(cached);
  logger.info({ vehicle_id }, "GPS Redis miss — falling back to PostgreSQL");
  const row = await repo.latestForVehicle(vehicle_id);
  if (!row) throw AppError.notFound("No GPS pings for this vehicle yet");
  const ping = present(row);
  await cacheLocation(ping, requester);
  return ping;
}

export async function getHistoryForTrip(trip_id, { since, limit }, requester) {
  if (requester.role === "driver") {
    const trip = await repo.findTrip(trip_id);
    if (!trip || trip.driver_id !== requester.id) {
      throw AppError.notFound("Trip not found");
    }
  }
  const rows = await repo.historyForTrip(trip_id, { since, limit });
  return rows.map(present);
}
