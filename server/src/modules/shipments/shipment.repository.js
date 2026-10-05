import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";
import { purgeTrips } from "../deliveries/deliveries.repository.js";

// origin_geom / dest_geom are `Unsupported("geometry(Point,4326)")` in
// schema.prisma, so they're invisible to the typed Prisma Client — every
// read and write in this file goes through $queryRaw, per
// prisma/RAW_SQL_NOTES.md §4. Everything else on `shipments` (status,
// commodity_type, priority, quantity) is a normal typed column; we keep
// those in the same raw statements only so a single query returns the
// full row, geometry included.
const SELECT_COLUMNS = Prisma.sql`
  s.shipment_id,
  s.commodity_type,
  s.priority,
  s.quantity::float8 AS quantity,
  s.status,
  ST_AsGeoJSON(s.origin_geom) AS origin_geom,
  ST_AsGeoJSON(s.dest_geom) AS dest_geom
`;

// District scoping: shipments have no district_id column (nothing on the
// diagram gives them one), so "is this shipment in my district" is a
// spatial question, not a foreign-key one. A shipment is considered in a
// district if either its origin or its destination point falls inside
// that district's zone polygon — a district officer cares about supply
// moving into their district as much as out of it.
//
// districtId === null means unrestricted (admin / state_officer, per
// middleware/auth.middleware.js#districtScope).
function districtFilter(districtId) {
  if (districtId == null) return Prisma.sql`TRUE`;
  return Prisma.sql`
    EXISTS (
      SELECT 1 FROM administrative_zones z
      WHERE z.zone_id = ${districtId}
        AND (ST_Within(s.origin_geom, z.geom) OR ST_Within(s.dest_geom, z.geom))
    )
  `;
}

function pointSql({ lat, lng }) {
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
}

export async function create({ commodity_type, priority, quantity, origin, dest }) {
  const rows = await prisma.$queryRaw`
    INSERT INTO shipments (commodity_type, priority, quantity, status, origin_geom, dest_geom)
    VALUES (
      ${commodity_type}::"CommodityType",
      ${priority ?? null}::"RoutePriority",
      ${quantity ?? null},
      'pending'::"ShipmentStatus",
      ${pointSql(origin)},
      ${pointSql(dest)}
    )
    RETURNING
      shipment_id,
      commodity_type,
      priority,
      quantity::float8 AS quantity,
      status,
      ST_AsGeoJSON(origin_geom) AS origin_geom,
      ST_AsGeoJSON(dest_geom) AS dest_geom
  `;
  return rows[0];
}

export async function list({ where, districtId, skip, take }) {
  const conditions = [districtFilter(districtId)];
  if (where.status) conditions.push(Prisma.sql`s.status = ${where.status}::"ShipmentStatus"`);
  if (where.commodity_type) {
    conditions.push(Prisma.sql`s.commodity_type = ${where.commodity_type}::"CommodityType"`);
  }
  if (where.priority) conditions.push(Prisma.sql`s.priority = ${where.priority}::"RoutePriority"`);

  const whereClause = Prisma.join(conditions, " AND ");

  return prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM shipments s
    WHERE ${whereClause}
    ORDER BY s.shipment_id DESC
    LIMIT ${take} OFFSET ${skip}
  `;
}

export async function count({ where, districtId }) {
  const conditions = [districtFilter(districtId)];
  if (where.status) conditions.push(Prisma.sql`s.status = ${where.status}::"ShipmentStatus"`);
  if (where.commodity_type) {
    conditions.push(Prisma.sql`s.commodity_type = ${where.commodity_type}::"CommodityType"`);
  }
  if (where.priority) conditions.push(Prisma.sql`s.priority = ${where.priority}::"RoutePriority"`);

  const whereClause = Prisma.join(conditions, " AND ");

  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM shipments s WHERE ${whereClause}
  `;
  return rows[0].count;
}

// districtId === undefined skips scoping entirely (used by write paths,
// which are not district-restricted — see shipment.service.js). Pass null
// explicitly for "statewide", a real zone_id for "restricted".
export async function findById(id, districtId = undefined) {
  const conditions = [Prisma.sql`s.shipment_id = ${id}`];
  if (districtId !== undefined) conditions.push(districtFilter(districtId));

  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM shipments s
    WHERE ${Prisma.join(conditions, " AND ")}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function update(id, dto) {
  const sets = [];
  if (dto.commodity_type !== undefined) {
    sets.push(Prisma.sql`commodity_type = ${dto.commodity_type}::"CommodityType"`);
  }
  if (dto.priority !== undefined) sets.push(Prisma.sql`priority = ${dto.priority}::"RoutePriority"`);
  if (dto.quantity !== undefined) sets.push(Prisma.sql`quantity = ${dto.quantity}`);
  if (dto.origin !== undefined) sets.push(Prisma.sql`origin_geom = ${pointSql(dto.origin)}`);
  if (dto.dest !== undefined) sets.push(Prisma.sql`dest_geom = ${pointSql(dto.dest)}`);

  if (sets.length === 0) return findById(id);

  const rows = await prisma.$queryRaw`
    UPDATE shipments
    SET ${Prisma.join(sets, ", ")}
    WHERE shipment_id = ${id}
    RETURNING
      shipment_id,
      commodity_type,
      priority,
      quantity::float8 AS quantity,
      status,
      ST_AsGeoJSON(origin_geom) AS origin_geom,
      ST_AsGeoJSON(dest_geom) AS dest_geom
  `;
  return rows[0] ?? null;
}

export async function updateStatus(id, status) {
  const rows = await prisma.$queryRaw`
    UPDATE shipments
    SET status = ${status}::"ShipmentStatus"
    WHERE shipment_id = ${id}
    RETURNING
      shipment_id,
      commodity_type,
      priority,
      quantity::float8 AS quantity,
      status,
      ST_AsGeoJSON(origin_geom) AS origin_geom,
      ST_AsGeoJSON(dest_geom) AS dest_geom
  `;
  return rows[0] ?? null;
}

// Permanent delete: its trips go first (they hold the FK), and the vehicle
// each trip was holding is released by purgeTrips.
export function hardDelete(shipment_id) {
  return prisma.$transaction(async (tx) => {
    const trips_removed = await purgeTrips(tx, { shipment_id });
    await tx.shipment.delete({ where: { shipment_id } });
    return trips_removed;
  });
}
