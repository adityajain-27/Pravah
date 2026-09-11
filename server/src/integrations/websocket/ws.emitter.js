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
