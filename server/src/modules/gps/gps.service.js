import { AppError } from "../../shared/errors/app.error.js";
import * as repo from "./gps.repository.js";
import { emitGpsUpdate } from "../../integrations/websocket/ws.emitter.js";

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
  // the row is already durably written above.
  if (ping) emitGpsUpdate(ping);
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
  for (const ping of presented) emitGpsUpdate(ping);
  return presented;
}

export async function getLatestForVehicle(vehicle_id, requester) {
  if (requester.role === "driver") {
    const vehicle = await repo.findVehicle(vehicle_id);
    if (!vehicle || vehicle.current_driver_id !== requester.id) {
      throw AppError.notFound("Vehicle not found");
    }
  }
  const row = await repo.latestForVehicle(vehicle_id);
  if (!row) throw AppError.notFound("No GPS pings for this vehicle yet");
  return present(row);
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
