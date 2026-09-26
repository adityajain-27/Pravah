import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { redisClient } from "./redis.client.js";

const LOCATION_KEY = (vehicleId) => `vehicle:${vehicleId}:location`;
const WATERMARK_KEY = (vehicleId) => `vehicle:${vehicleId}:location:watermark`;

// The watermark is retained after the hot location expires so an old offline
// packet cannot revive a vehicle with an older timestamp.
const STORE_IF_NEWER = `
  local watermark = redis.call("GET", KEYS[2])
  if watermark and tonumber(ARGV[2]) <= tonumber(watermark) then
    return 0
  end
  redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[3])
  redis.call("SET", KEYS[2], ARGV[2])
  return 1
`;

export async function setLatestLocation(location) {
  if (!redisClient.isReady) return false;

  try {
    const accepted = await redisClient.eval(STORE_IF_NEWER, {
      keys: [LOCATION_KEY(location.vehicle_id), WATERMARK_KEY(location.vehicle_id)],
      arguments: [
        JSON.stringify(location),
        String(new Date(location.ts).getTime()),
        String(env.GPS_LOCATION_TTL_SECONDS),
      ],
    });
    return accepted === 1;
  } catch (err) {
    logger.error({ err, vehicle_id: location.vehicle_id }, "GPS Redis write failed");
    return false;
  }
}

// Used by simulation.service.js#reset — without this, a reset trip still
// shows the vehicle's last simulated position via gps.service.js's Redis-
// first read path (getLatestForVehicle), even after the durable pings and
// the watermark's whole reason for existing (rejecting a replay with an
// older ts) would otherwise block a fresh sim run from starting over.
export async function clearLatestLocation(vehicleId) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.del([LOCATION_KEY(vehicleId), WATERMARK_KEY(vehicleId)]);
  } catch (err) {
    logger.error({ err, vehicle_id: vehicleId }, "GPS Redis clear failed");
  }
}

export async function getLatestLocation(vehicleId) {
  if (!redisClient.isReady) return null;

  try {
    const value = await redisClient.get(LOCATION_KEY(vehicleId));
    if (!value) return null;
    return JSON.parse(value);
  } catch (err) {
    logger.error({ err, vehicle_id: vehicleId }, "GPS Redis read failed");
    return null;
  }
}