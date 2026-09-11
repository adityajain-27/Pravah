import { z } from "zod";

export const TRIP_STATUSES = ["assigned", "in_transit", "delayed", "delivered"];

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});


export const createTripSchema = z.object({
  shipment_id: z.coerce.number().int().positive(),
  vehicle_id: z.coerce.number().int().positive(),
  driver_id: z.uuid(),
});

export const updateStatusSchema = z.object({
  status: z.enum(TRIP_STATUSES),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(TRIP_STATUSES).optional(),
  driver_id: z.uuid().optional(),
  vehicle_id: z.coerce.number().int().positive().optional(),
});