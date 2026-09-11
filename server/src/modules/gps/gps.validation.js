import { z } from "zod";

// Matches the Prisma enum GpsEventType in schema.prisma — keep in sync.
export const GPS_EVENT_TYPES = ["moving", "stopped_too_long", "off_route", "delivered"];

const pingBody = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  trip_id: z.coerce.number().int().positive().optional(),
  ts: z.coerce.date(),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  speed_kmh: z.coerce.number().min(0).max(300).optional(),
  event_type: z.enum(GPS_EVENT_TYPES).default("moving"),
});

export const createPingSchema = pingBody;

// Offline-first mobile client: driver queues pings while signal is down
// and flushes them all on reconnect (README: "offline-first + SMS
// fallback"). Capped at 500/request — a day of 1-min pings is ~1440, so a
// client should chunk beyond that rather than send one giant payload.
export const batchPingSchema = z.object({
  pings: z.array(pingBody).min(1).max(500),
});

export const vehicleIdParamSchema = z.object({
  vehicleId: z.coerce.number().int().positive(),
});

export const tripIdParamSchema = z.object({
  tripId: z.coerce.number().int().positive(),
});

export const historyQuerySchema = z.object({
  since: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});
