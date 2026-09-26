import { getIo, isWebsocketReady } from "./ws.server.js";
import { logger } from "../../config/logger.js";

// Thin emit helpers so alerts/notifications services don't import
// socket.io directly. Every function is a no-op (logged once) if the ws
// server hasn't been initialized — lets the rest of the alert pipeline
// (ingest, persistence, push, sms) keep working even if ws setup fails.

function safeEmit(fn) {
  if (!isWebsocketReady()) {
    logger.warn("ws not initialized — skipping realtime emit");
    return false;
  }
  fn(getIo());
  return true;
}

export function emitToUser(user_id, event, payload) {
  return safeEmit((io) => io.to(`user:${user_id}`).emit(event, payload));
}

export function emitToZone(zone_id, event, payload) {
  return safeEmit((io) => io.to(`zone:${zone_id}`).emit(event, payload));
}

export function emitToStatewide(event, payload) {
  return safeEmit((io) => io.to("statewide").emit(event, payload));
}

// Convenience used by alerts.service.js right after an Alert is persisted —
// fans the same "alert:new" event out to the zone room and the statewide
// room in one call, so dashboard clients in either get it live.
export function emitAlertCreated(alert) {
  emitToStatewide("alert:new", alert);
  if (alert.zone_id != null) emitToZone(alert.zone_id, "alert:new", alert);
}

// One room per trip — a dashboard tracking a specific delivery joins
// `trip:<trip_id>` (see ws.server.js's "trip:join" handler) instead of
// every client receiving every vehicle's position. Pings with no trip_id
// (idle/unassigned vehicle pings) simply aren't broadcast live.
export function emitToTrip(trip_id, event, payload) {
  return safeEmit((io) => io.to(`trip:${trip_id}`).emit(event, payload));
}

// Used by gps.service.js right after a ping is durably written.
export function emitGpsUpdate(ping) {
  if (ping.trip_id != null) emitToTrip(ping.trip_id, "gps:update", ping);
}

// Fired once the background truck-reroute batch for a disruption finishes
// (incidents.service.js#createDisruptionAndRerouteTrucks /
// #maybeAutoReroute) — the create/report/evidence call itself already
// returned long before this, so the dashboard needs its own signal to know
// rerouting is done rather than assuming it happened synchronously.
// Same statewide + zone fan-out as emitAlertCreated: an officer watching
// the disruption they just logged needs this regardless of role, and
// isn't necessarily in any affected trip's room. zone_id is passed
// through when the disruption has one; most manual/map-click disruptions
// don't (createWith1KmBuffer defaults it to whatever the dto carried).
export function emitRerouteBatchComplete(disruption_id, result, zone_id) {
  emitToStatewide("disruption:rerouted", { disruption_id, ...result });
  if (zone_id != null) emitToZone(zone_id, "disruption:rerouted", { disruption_id, ...result });
}
