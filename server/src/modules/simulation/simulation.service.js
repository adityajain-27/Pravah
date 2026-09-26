import { AppError } from "../../shared/errors/app.error.js";
import * as engine from "./simulation.engine.js";

export async function start(trip_id, params) {
  try {
    return await engine.startSimulation(trip_id, params);
  } catch (err) {
    // engine throws plain Error for "already running" / "no route" /
    // "no driver" — all client-fixable states, not server faults.
    throw AppError.conflict(err.message);
  }
}

export function stop(trip_id) {
  const stopped = engine.stopSimulation(trip_id);
  if (!stopped) throw AppError.notFound("No simulation running for this trip");
  return engine.getStatus(trip_id);
}

export async function reset(trip_id) {
  await engine.resetSimulation(trip_id);
  return { running: false };
}

export function status(trip_id) {
  return engine.getStatus(trip_id);
}
