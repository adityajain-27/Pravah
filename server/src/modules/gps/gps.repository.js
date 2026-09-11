import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// geom is `Unsupported("geometry(Point, 4326)")` in schema.prisma — invisible
// to the typed client entirely. Every read/write here goes through raw SQL,
// per prisma/RAW_SQL_NOTES.md §4. Selected columns are the same shape on
// every query so gps.service.js#present can stay a single function.
const PING_COLUMNS = Prisma.sql`
  id, trip_id, vehicle_id, ts, speed_kmh, event_type, ST_AsGeoJSON(geom) AS geom
`;

export async function insertPing({ vehicle_id, trip_id, ts, lat, lng, speed_kmh, event_type }) {
  const rows = await prisma.$queryRaw`
    INSERT INTO gps_pings (trip_id, vehicle_id, ts, geom, speed_kmh, event_type)
    VALUES (
      ${trip_id ?? null},
      ${vehicle_id},
      ${ts},
      ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
      ${speed_kmh ?? null},
      ${event_type}::"GpsEventType"
    )
    -- (trip_id, ts) is UNIQUE — an offline batch retried after a partial
    -- failure would otherwise 500 on the pings that already made it in.
    ON CONFLICT (trip_id, ts) DO NOTHING
    RETURNING ${PING_COLUMNS}
  `;
  return rows[0] ?? null;
}

export async function insertPings(pings) {
  // No multi-row RETURNING-per-item in a single $queryRaw, and pings can
  // be up to 500 per batch — insert sequentially inside one transaction so
  // a mid-batch failure doesn't leave a half-synced offline queue.
  return prisma.$transaction((tx) =>
    Promise.all(pings.map((p) => insertPingTx(tx, p))),
  ).then((rows) => rows.filter(Boolean));
}

async function insertPingTx(tx, { vehicle_id, trip_id, ts, lat, lng, speed_kmh, event_type }) {
  const rows = await tx.$queryRaw`
    INSERT INTO gps_pings (trip_id, vehicle_id, ts, geom, speed_kmh, event_type)
    VALUES (
      ${trip_id ?? null},
      ${vehicle_id},
      ${ts},
      ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
      ${speed_kmh ?? null},
      ${event_type}::"GpsEventType"
    )
    ON CONFLICT (trip_id, ts) DO NOTHING
    RETURNING ${PING_COLUMNS}
  `;
  return rows[0] ?? null;
}

export async function latestForVehicle(vehicle_id) {
  const rows = await prisma.$queryRaw`
    SELECT ${PING_COLUMNS}
    FROM gps_pings
    WHERE vehicle_id = ${vehicle_id}
    ORDER BY ts DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function historyForTrip(trip_id, { since, limit }) {
  return prisma.$queryRaw`
    SELECT ${PING_COLUMNS}
    FROM gps_pings
    WHERE trip_id = ${trip_id}
      ${since ? Prisma.sql`AND ts >= ${since}` : Prisma.empty}
    ORDER BY ts ASC
    LIMIT ${limit}
  `;
}

// Ownership checks for the ingestion endpoint — typed client is fine here,
// nothing geometry-related.
export function findVehicle(vehicle_id) {
  return prisma.vehicle.findUnique({ where: { vehicle_id } });
}

export function findTrip(trip_id) {
  return prisma.trip.findUnique({ where: { trip_id } });
}
