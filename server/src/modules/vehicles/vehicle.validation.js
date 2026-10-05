import { z } from "zod";

// Matches the Prisma enums in schema.prisma (VehicleType / VehicleStatus) —
// keep these in sync if the schema enum ever changes.
export const VEHICLE_TYPES = ["truck", "mini_truck", "pickup", "motorcycle", "boat", "other"];
export const VEHICLE_STATUSES = ["available", "on_trip", "maintenance", "offline"];

const regNo = z.string().trim().min(4).max(20);
const decimalField = z.coerce.number().positive().max(9999.99).optional();

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const removeQuerySchema = z.object({
  permanent: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
});

export const createVehicleSchema = z.object({
  reg_no: regNo,
  type: z.enum(VEHICLE_TYPES),
  gvw_tonnes: decimalField,
  height_m: decimalField,
  width_m: decimalField,
  device_id: z.string().trim().min(1).max(120).optional(),
  status: z.enum(VEHICLE_STATUSES).optional(),
});

export const updateVehicleSchema = z.object({
  reg_no: regNo.optional(),
  type: z.enum(VEHICLE_TYPES).optional(),
  gvw_tonnes: decimalField,
  height_m: decimalField,
  width_m: decimalField,
  device_id: z.string().trim().min(1).max(120).optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

export const updateStatusSchema = z.object({
  status: z.enum(VEHICLE_STATUSES),
});

export const assignDriverSchema = z.object({
  // null explicitly unassigns the current driver
  driver_id: z.uuid().nullable(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(VEHICLE_STATUSES).optional(),
  type: z.enum(VEHICLE_TYPES).optional(),
});
