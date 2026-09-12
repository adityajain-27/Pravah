import { z } from "zod";

export const TRIP_STATUSES = ["assigned", "in_transit", "delayed", "delivered"];

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});


export const createTripSchema = z.object({
  shipment_id: z.coerce.number().int().positive(),
  vehicle_id: z.coerce.number().int().positive(),
  driver_id: z.uuid(),
  // Dispatcher-set departure time. Omitted means "depart now" — the trip
  // is assigned and the driver is expected to roll immediately, which is
  // how every trip behaved before this column existed.
  scheduled_departure_at: z.coerce.date().optional(),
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