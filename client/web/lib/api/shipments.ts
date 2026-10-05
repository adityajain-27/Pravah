"use client";

// Shipment CRUD — server/src/modules/shipments. dispatch.ts already owns
// fetchPendingShipments() for the assign flow; this module is the general
// list (any status) + create for the /shipments dashboard page.

import { http } from "@/lib/api/http";
import type { CommodityType, LatLng, RoutePriority, Shipment } from "@/lib/types/api";

export type CreateShipmentInput = {
  commodity_type: CommodityType;
  priority?: RoutePriority;
  quantity?: number;
  origin: LatLng;
  dest: LatLng;
};

export async function fetchShipments(): Promise<Shipment[]> {
  const { data } = await http.paginated<Shipment[]>("/shipments?limit=100");
  return data;
}

export function createShipment(input: CreateShipmentInput): Promise<Shipment> {
  return http.post<Shipment>("/shipments", input);
}

/** Permanent delete — also removes any trips carrying it. */
export function deleteShipment(id: number): Promise<unknown> {
  return http.del(`/shipments/${id}`);
}
