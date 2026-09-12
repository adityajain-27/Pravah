"use client";

// Real data layer for the command dashboard. Talks ONLY to the actual
// Express + Prisma backend via lib/api/http.ts (Bearer-token, auto-refresh)
// plus the real Socket.IO server (lib/socket.ts) for live updates — no
// FastAPI digital-twin, no SSE, no fabricated fields.

import { create } from "zustand";
import { http } from "@/lib/api/http";
import { useAuthStore } from "@/store/authStore";
import { getSocket, disconnectSocket } from "@/lib/socket";
import type { Alert, Disruption, FieldReport, Vehicle } from "@/lib/types/api";

export type ConnectionStatus = "connecting" | "live" | "offline" | "error";

type DashboardState = {
  disruptions: Disruption[];
  alerts: Alert[];
  fieldReports: FieldReport[];
  // Fleet roster only — GET /vehicles has no live lat/lon (that lives in
  // GPS pings, per-trip, over the socket). Showing a made-up position here
  // would be exactly the fabrication the spec forbids; the map's vehicle
  // layer stays off until a real fleet-wide live-position endpoint exists
  // (Phase 2 item) or a specific trip is joined via lib/socket.ts#joinTrip.
  vehicles: Vehicle[];
  connectionStatus: ConnectionStatus;
  selectedDisruptionId: number | null;

  selectDisruption: (id: number | null) => void;
  refreshDisruptions: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  refreshFieldReports: () => Promise<void>;
  refreshVehicles: () => Promise<void>;
  refreshAll: () => Promise<void>;

  /** Opens sockets + starts polling. Returns a cleanup fn — call from a useEffect. */
  connect: () => () => void;

  updateDisruptionStatus: (id: number, status: Disruption["status"]) => Promise<void>;
  updateFieldReportStatus: (id: string, status: FieldReport["status"]) => Promise<void>;
};

export const useDashboardStore = create<DashboardState>((set, get) => ({
  disruptions: [],
  alerts: [],
  fieldReports: [],
  vehicles: [],
  connectionStatus: "connecting",
  selectedDisruptionId: null,

  selectDisruption: (id) => set({ selectedDisruptionId: id }),

  refreshDisruptions: async () => {
    // Public read, no auth required — server/src/modules/incidents/incidents.routes.js
    const { data } = await http.paginated<Disruption[]>("/disruptions?status=active&limit=100");
    set({ disruptions: data });
  },

  refreshAlerts: async () => {
    const { data } = await http.paginated<Alert[]>("/alerts?limit=50");
    set({ alerts: data });
  },

  refreshFieldReports: async () => {
    // Only REPORT_VERIFIERS (admin/state_officer/district_officer) can list —
    // 403s for other roles are expected and swallowed by refreshAll's catch.
    // Fetches every status, not just pending, so the verification queue's
    // confirmed/rejected/all filter tabs have real data to filter client-side.
    const { data } = await http.paginated<FieldReport[]>("/field-reports?limit=100");
    set({ fieldReports: data });
  },

  refreshVehicles: async () => {
    // FLEET_VIEWERS only (admin/logistician/state_officer/district_officer/
    // pwd_engineer) — 403s for a driver account, swallowed in refreshAll.
    const { data } = await http.paginated<Vehicle[]>("/vehicles?limit=100");
    set({ vehicles: data });
  },

  refreshAll: async () => {
    try {
      await Promise.all([get().refreshDisruptions(), get().refreshAlerts()]);
      // Field reports / fleet list are role-gated; don't let a 403 for a
      // driver/citizen account knock the whole dashboard into an error state.
      await Promise.all([
        get().refreshFieldReports().catch(() => {}),
        get().refreshVehicles().catch(() => {}),
      ]);
      set({ connectionStatus: "live" });
    } catch (err) {
      console.error("PRAVAH dashboard refresh failed:", err);
      set({ connectionStatus: "error" });
    }
  },

  connect: () => {
    set({ connectionStatus: "connecting" });
    get().refreshAll();

    const token = useAuthStore.getState().accessToken;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    if (token) {
      const socket = getSocket(token);

      // A new/escalated disruption always produces an alert — there is no
      // separate "disruption:new" event on the server, so re-pulling
      // disruptions here (not just appending the alert) is what keeps the
      // map/event stream honest.
      socket.on("alert:new", (alert: Alert) => {
        set((s) => ({ alerts: [alert, ...s.alerts].slice(0, 50) }));
        get().refreshDisruptions();
      });

      socket.on("connect", () => set({ connectionStatus: "live" }));
      socket.on("disconnect", () => set({ connectionStatus: "offline" }));
      socket.on("connect_error", () => set({ connectionStatus: "error" }));
    }

    // Belt-and-braces poll — field reports and disruption status changes
    // made by other officers don't have a push event at all yet.
    pollTimer = setInterval(() => get().refreshAll(), 15000);

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      disconnectSocket();
      set({ connectionStatus: "offline" });
    };
  },

  updateDisruptionStatus: async (id, status) => {
    await http.patch(`/disruptions/${id}/status`, { status });
    await get().refreshDisruptions();
  },

  updateFieldReportStatus: async (id, status) => {
    await http.patch(`/field-reports/${id}/status`, { status });
    await get().refreshFieldReports();
  },
}));

export function selectDisruptionById(disruptions: Disruption[], id: number | null) {
  if (id == null) return undefined;
  return disruptions.find((d) => d.disruption_id === id);
}