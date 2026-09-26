"use client";

// Server-side GPS simulation controls — server/src/modules/simulation.
// Admin-only, mirrors the walking logic of server/scripts/simulate_gps.py
// but driven by dashboard buttons instead of a terminal.

import { http } from "@/lib/api/http";

export type SimulationStatus = {
  running: boolean;
  ping_count?: number;
  fail_count?: number;
  current_index?: number;
  total_points?: number;
  using_current_route?: boolean;
  speed_kmh?: number;
  interval_s?: number;
  loop?: boolean;
};

export type StartSimulationInput = {
  speed_kmh?: number;
  interval_s?: number;
  loop?: boolean;
};

export function startSimulation(tripId: number, input: StartSimulationInput = {}): Promise<SimulationStatus> {
  return http.post<SimulationStatus>(`/simulation/${tripId}/start`, input);
}

export function stopSimulation(tripId: number): Promise<SimulationStatus> {
  return http.post<SimulationStatus>(`/simulation/${tripId}/stop`);
}

export function resetSimulation(tripId: number): Promise<SimulationStatus> {
  return http.post<SimulationStatus>(`/simulation/${tripId}/reset`);
}

export function fetchSimulationStatus(tripId: number): Promise<SimulationStatus> {
  return http.get<SimulationStatus>(`/simulation/${tripId}/status`);
}
