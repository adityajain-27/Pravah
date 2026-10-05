"use client";

// Fleet (vehicle) CRUD — server/src/modules/vehicles. Create/list are the
// only two operations the /fleet dashboard page needs; dispatch.ts already
// owns fetchAvailableVehicles() for the assign flow, so this module doesn't
// duplicate that.

import { http } from "@/lib/api/http";
import type { Vehicle, VehicleType, VehicleStatus } from "@/lib/types/api";

export type CreateVehicleInput = {
  reg_no: string;
  type: VehicleType;
  gvw_tonnes?: number;
  height_m?: number;
  width_m?: number;
  device_id?: string;
  status?: VehicleStatus;
};

export async function fetchVehicles(): Promise<Vehicle[]> {
  const { data } = await http.paginated<Vehicle[]>("/vehicles?limit=100");
  return data;
}

export function createVehicle(input: CreateVehicleInput): Promise<Vehicle> {
  return http.post<Vehicle>("/vehicles", input);
}

/** Permanent delete (not the soft "offline" deactivate) — also removes its trips. */
export function deleteVehicle(id: number): Promise<unknown> {
  return http.del(`/vehicles/${id}?permanent=true`);
}
