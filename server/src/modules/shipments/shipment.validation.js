import { z } from "zod";

// Matches the Prisma enums in schema.prisma (CommodityType / RoutePriority /
// ShipmentStatus) — keep these in sync if the schema enum ever changes.
export const COMMODITY_TYPES = [
  "medicine",
  "essential_food",
  "fuel",
  "agri_perishable",
  "construction",
  "general",
];
export const ROUTE_PRIORITIES = ["emergency", "essential", "general"];
export const SHIPMENT_STATUSES = ["pending", "assigned", "in_transit", "delivered", "cancelled"];

// origin/dest come in as lat/lng from the client and are written out as
// PostGIS points (lng, lat order) in shipment.repository.js.
const latLng = z.object({
  lat: z.coerce.number().gte(-90).lte(90),
  lng: z.coerce.number().gte(-180).lte(180),
});

const quantity = z.coerce.number().positive().max(999999999999.99).optional();

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const createShipmentSchema = z.object({
  commodity_type: z.enum(COMMODITY_TYPES),
  priority: z.enum(ROUTE_PRIORITIES).optional(),
  quantity,
  origin: latLng,
  dest: latLng,
  // status is deliberately not accepted here — every shipment is created
  // "pending" and moves forward only through dispatch (assign a trip) or
  // PATCH /:id/cancel, never by the client dictating an initial status.
});

export const updateShipmentSchema = z
  .object({
    commodity_type: z.enum(COMMODITY_TYPES).optional(),
    priority: z.enum(ROUTE_PRIORITIES).optional(),
    quantity,
    origin: latLng.optional(),
    dest: latLng.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(SHIPMENT_STATUSES).optional(),
  commodity_type: z.enum(COMMODITY_TYPES).optional(),
  priority: z.enum(ROUTE_PRIORITIES).optional(),
});
