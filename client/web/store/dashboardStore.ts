"use client";

// Real data layer for the command dashboard. Talks ONLY to the actual
// Express + Prisma backend via lib/api/http.ts (Bearer-token, auto-refresh)
// plus the real Socket.IO server (lib/socket.ts) for live updates — no
// FastAPI digital-twin, no SSE, no fabricated fields.

import { create } from "zustand";
import { http } from "@/lib/api/http";
import { useAuthStore } from "@/store/authStore";
import { getSocket, disconnectSocket } from "@/lib/socket";
import {
  fetchDisruptionDetail,
  fetchDisruptionImpact,
  deleteDisruption as apiDeleteDisruption,
  type RerouteBatchResult,
} from "@/lib/api/incidents";
import { fetchBottlenecks, fetchSupplyGaps } from "@/lib/api/network";
import type {
  Alert, Bottleneck, Disruption, DisruptionDetail, DisruptionImpact,
  DisruptionOrReportType, FieldReport, FieldReportStatus, SupplyGap, Vehicle,
} from "@/lib/types/api";

export type ConnectionStatus = "connecting" | "live" | "offline" | "error";

// Fired when the background truck-reroute batch for a disruption finishes
// (ws.emitter.js#emitRerouteBatchComplete) — read by a toast in
// CommandNav.tsx so the officer who logged the disruption (or whose
// report/evidence auto-escalated one) finds out what happened without
// having to go check a trip's route panel manually.
export type RerouteToast = { id: string; result: RerouteBatchResult };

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
  supplyGaps: SupplyGap[];
  bottlenecks: Bottleneck[];
  situationalLoading: boolean;
  situationalLastUpdated: string | null;
  connectionStatus: ConnectionStatus;
  selectedDisruptionId: number | null;
  selectedAlert: Alert | null;

  // Pushed to GET /field-reports as ?status=&type= — see refreshFieldReports.
  reportFilter: { status: FieldReportStatus | null; type: DisruptionOrReportType | null };
  /** meta.total for the CURRENT filter, so the UI can say how many matched beyond the page. */
  fieldReportTotal: number;
  /** Unfiltered count of status=pending — the dashboard metric, filter-independent. */
  pendingReportCount: number;

  // Detail for the currently-selected disruption, fetched lazily on select.
  // The list endpoint doesn't carry the evidence ledger, so the drawer has to
  // pull GET /disruptions/:id separately — that's the whole confidence story.
  detail: DisruptionDetail | null;
  impact: DisruptionImpact | null;
  detailLoading: boolean;

  /** Queue of reroute-complete toasts, oldest first — CommandNav renders and dismisses them. */
  rerouteToasts: RerouteToast[];
  dismissRerouteToast: (id: string) => void;

  selectDisruption: (id: number | null) => void;
  selectAlert: (alert: Alert | null) => void;
  refreshDisruptions: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  refreshFieldReports: () => Promise<void>;
  setReportFilter: (next: Partial<DashboardState["reportFilter"]>) => Promise<void>;
  refreshVehicles: () => Promise<void>;
  refreshSituational: () => Promise<void>;
  refreshDetail: (id?: number) => Promise<void>;
  refreshAll: () => Promise<void>;

  /** Opens sockets + starts polling. Returns a cleanup fn — call from a useEffect. */
  connect: () => () => void;

  updateDisruptionStatus: (id: number, status: Disruption["status"]) => Promise<void>;
  deleteDisruption: (id: number) => Promise<void>;
  updateFieldReportStatus: (id: number, status: FieldReport["status"], note?: string) => Promise<void>;
};

export const useDashboardStore = create<DashboardState>((set, get) => ({
  disruptions: [],
  alerts: [],
  fieldReports: [],
  vehicles: [],
  supplyGaps: [],
  bottlenecks: [],
  situationalLoading: false,
  situationalLastUpdated: null,
  connectionStatus: "connecting",
  selectedDisruptionId: null,
  selectedAlert: null,
  reportFilter: { status: "pending", type: null },
  fieldReportTotal: 0,
  pendingReportCount: 0,
  detail: null,
  impact: null,
  detailLoading: false,
  rerouteToasts: [],

  dismissRerouteToast: (id) => {
    set((s) => ({ rerouteToasts: s.rerouteToasts.filter((t) => t.id !== id) }));
  },

  selectAlert: (alert) => {
    set({ selectedAlert: alert });
  },

  selectDisruption: (id) => {
    // Clear the previous detail immediately — otherwise the drawer briefly
    // renders the OLD disruption's evidence under the NEW one's header.
    set({ selectedDisruptionId: id, detail: null, impact: null });
    if (id != null) get().refreshDetail(id);
  },

  refreshDisruptions: async () => {
    // Public read, no auth required — server/src/modules/incidents/incidents.routes.js
    const { data } = await http.paginated<Disruption[]>("/disruptions?status=active&limit=100");
    set({ disruptions: data });
  },

  refreshAlerts: async () => {
    const { data } = await http.paginated<Alert[]>("/alerts?source=sachet&limit=50");
    set({ alerts: data });
  },

  refreshFieldReports: async () => {
    // Only REPORT_VERIFIERS (admin/state_officer/district_officer) can list —
    // 403s for other roles are expected and swallowed by refreshAll's catch.
    //
    // The filter goes to the SERVER (?status=&type=, both real query params on
    // field-report.validation.js#listQuerySchema) rather than being applied to
    // a client-side slice. With limit capped at 100 and ORDER BY created_at
    // DESC, filtering locally would mean "pending reports among the 100 most
    // recent" — which silently hides the old pending report that's been
    // waiting longest, exactly the one a verification queue exists to surface.
    const { reportFilter } = get();
    const params = new URLSearchParams({ limit: "100" });
    if (reportFilter.status) params.set("status", reportFilter.status);
    if (reportFilter.type) params.set("type", reportFilter.type);
    const { data, meta } = await http.paginated<FieldReport[]>(`/field-reports?${params.toString()}`);
    set({ fieldReports: data, fieldReportTotal: meta.total });

    // The "pending review" metric has to be a real count, not
    // fieldReports.filter(...) — once the officer switches the queue to
    // "confirmed", the list holds no pending rows at all and a derived count
    // would read 0. When pending IS the active filter, meta.total above
    // already is that number, so skip the extra request.
    if (reportFilter.status === "pending" && !reportFilter.type) {
      set({ pendingReportCount: meta.total });
    } else {
      // limit=1 — we only want meta.total, not the rows.
      const { meta: pendingMeta } = await http.paginated<FieldReport[]>("/field-reports?status=pending&limit=1");
      set({ pendingReportCount: pendingMeta.total });
    }
  },

  setReportFilter: async (next) => {
    set((s) => ({ reportFilter: { ...s.reportFilter, ...next } }));
    await get().refreshFieldReports();
  },

  refreshVehicles: async () => {
    // FLEET_VIEWERS only (admin/logistician/state_officer/district_officer/
    // pwd_engineer) — 403s for a driver account, swallowed in refreshAll.
    const { data } = await http.paginated<Vehicle[]>("/vehicles?limit=100");
    set({ vehicles: data });
  },

  // Public reads (no auth on either route) — supply gaps are the headline
  // "Diphu has 2 days of insulin and NH-6 is cut" story, bottlenecks are the
  // most-disrupted named corridors.
  refreshSituational: async () => {
    try {
      const [gaps, necks] = await Promise.all([fetchSupplyGaps(), fetchBottlenecks(20)]);
      set({
        supplyGaps: gaps,
        bottlenecks: necks,
        situationalLoading: false,
        situationalLastUpdated: new Date().toISOString(),
      });
    } catch (err) {
      console.error("PRAVAH situational refresh failed:", err);
    }
  },

  // Pulls the evidence ledger + confidence_breakdown for one disruption.
  // Impact is fetched alongside but tolerated failing on its own: getImpact
  // runs a raw array-overlap query against trips, and a disruption with no
  // affected_segment_ids yet is a normal state, not an error worth blanking
  // the drawer for.
  refreshDetail: async (id) => {
    const targetId = id ?? get().selectedDisruptionId;
    if (targetId == null) return;
    set({ detailLoading: true });
    try {
      const [detail, impact] = await Promise.all([
        fetchDisruptionDetail(targetId),
        fetchDisruptionImpact(targetId).catch(() => null),
      ]);
      // The user may have selected something else (or closed the drawer)
      // while these were in flight — don't clobber the newer selection.
      if (get().selectedDisruptionId !== targetId) return;
      set({ detail, impact });
    } catch (err) {
      console.error("PRAVAH disruption detail failed:", err);
      if (get().selectedDisruptionId === targetId) set({ detail: null, impact: null });
    } finally {
      set({ detailLoading: false });
    }
  },

  refreshAll: async () => {
    try {
      await Promise.all([get().refreshDisruptions(), get().refreshAlerts()]);
      // Field reports / fleet list are role-gated; don't let a 403 for a
      // driver/citizen account knock the whole dashboard into an error state.
      // Situational awareness is public but its tables can be empty — same
      // treatment, a failure there shouldn't mark the dashboard offline.
      await Promise.all([
        get().refreshFieldReports().catch(() => {}),
        get().refreshVehicles().catch(() => {}),
        get().refreshSituational().catch(() => {}),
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
        get().refreshSituational().catch(() => {});
      });

      // ws.emitter.js#emitRerouteBatchComplete — fires once, after
      // whichever trigger (manual map-click or auto-reroute off a field
      // report/SACHET/IMD escalation) finishes rerouting its affected
      // trucks in the background. Refreshing disruptions here keeps
      // segment/impact counts current; the toast is the part that tells
      // the officer it actually happened, since nothing in this UI blocks
      // on the reroute anymore.
      socket.on("disruption:rerouted", (result: RerouteBatchResult) => {
        const id = `${result.disruption_id}-${Date.now()}`;
        set((s) => ({ rerouteToasts: [...s.rerouteToasts, { id, result }] }));
        get().refreshDisruptions();
        get().refreshSituational().catch(() => {});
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
    // Keep the open drawer consistent with what we just wrote — the list
    // refresh above doesn't touch `detail`, which is a separate fetch.
    if (get().selectedDisruptionId === id) await get().refreshDetail(id);
  },

  deleteDisruption: async (id) => {
    await apiDeleteDisruption(id);
    if (get().selectedDisruptionId === id) {
      set({ selectedDisruptionId: null, detail: null, impact: null });
    }
    await get().refreshDisruptions();
  },

  updateFieldReportStatus: async (id, status, note) => {
    await http.patch(`/field-reports/${id}/status`, note ? { status, note } : { status });
    await get().refreshFieldReports();
  },
}));

export function selectDisruptionById(disruptions: Disruption[], id: number | null) {
  if (id == null) return undefined;
  return disruptions.find((d) => d.disruption_id === id);
}