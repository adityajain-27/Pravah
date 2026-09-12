"use client";

import { create } from "zustand";
import { api } from "@/lib/api/client";
import type {
  Alert,
  DisruptionIncident,
  IsolatedNodesResponse,
  NetworkResilienceScore,
  VehicleTelemetry,
} from "@/lib/types/api";

type CommandCenterState = {
  incidents: DisruptionIncident[];
  alerts: Alert[];
  vehicles: VehicleTelemetry[];
  resilience: NetworkResilienceScore | null;
  isolatedNodes: IsolatedNodesResponse | null;
  connectionStatus: "connecting" | "live" | "offline" | "error";
  selectedIncidentId: string | null;
  selectIncident: (id: string | null) => void;
  refresh: () => Promise<void>;
  connect: () => () => void;
};

export const useCommandCenterStore = create<CommandCenterState>((set, get) => ({
  incidents: [],
  alerts: [],
  vehicles: [],
  resilience: null,
  isolatedNodes: null,
  connectionStatus: "connecting",
  selectedIncidentId: null,
  selectIncident: (id) => set({ selectedIncidentId: id }),

  refresh: async () => {
    try {
      const [incidents, alerts, vehiclesRes, resilience, isolatedNodes] = await Promise.all([
        api.incidents(),
        api.alerts(),
        api.vehicles(),
        api.resilience(),
        api.isolatedNodes(),
      ]);
      set({
        incidents,
        alerts,
        vehicles: vehiclesRes.vehicles,
        resilience,
        isolatedNodes,
        connectionStatus: "live",
      });
    } catch (err) {
      console.error("PRAVAH API refresh failed:", err);
      set({ connectionStatus: "error" });
    }
  },

  // Opens the real SSE connection to the digital twin. On any event we
  // simply re-pull the REST snapshot — the API is the single source of
  // truth, SSE just tells us when it's worth asking again.
  connect: () => {
    set({ connectionStatus: "connecting" });
    get().refresh();

    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    try {
      es = new EventSource(api.streamUrl());
      es.onmessage = () => get().refresh();
      es.onerror = () => set((s) => (s.connectionStatus === "live" ? { connectionStatus: "live" } : { connectionStatus: "error" }));
    } catch {
      // EventSource unsupported/unreachable — fall back to polling below
    }

    // Belt-and-braces poll, since vehicles/resilience change even without
    // an explicit SSE event firing for them.
    pollTimer = setInterval(() => get().refresh(), 8000);

    return () => {
      es?.close();
      if (pollTimer) clearInterval(pollTimer);
      set({ connectionStatus: "offline" });
    };
  },
}));

export function selectIncidentById(incidents: DisruptionIncident[], id: string | null) {
  if (!id) return undefined;
  return incidents.find((i) => i.incident_id === id);
}
