import { z } from "zod";

export const ROUTE_PRIORITIES = ["emergency", "essential", "general"];

const latLng = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const findRouteSchema = z.object({
  origin: latLng,
  destination: latLng,
  vehicle_id: z.coerce.number().int().positive().optional(),
  priority: z.enum(ROUTE_PRIORITIES).default("general"),
});

export const requestIdParamSchema = z.object({
  requestId: z.coerce.number().int().positive(),
});
