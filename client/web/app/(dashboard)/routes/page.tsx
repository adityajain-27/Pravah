"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CommandNav } from "@/components/command/CommandNav";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import type { PlaceResult } from "@/lib/api/geocode";
import { fetchRoute } from "@/lib/api/router";
import { IconRoute, IconClock, IconTriangleAlert, IconMapPin } from "@/components/marketing/icons";

const RouteMapView = dynamic(() => import("@/components/command/RouteMapView").then((m) => m.RouteMapView), {
  ssr: false,
  loading: () => <div className="glass-panel-light flex h-full w-full items-center justify-center rounded-2xl text-[12px] text-neutral-400">Loading map…</div>,
});

type RiskSummary = {
  max_risk_score: number | null;
  high_risk_segments: number;
  medium_risk_segments: number;
  risk_label: "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";
  scored_segments: number;
};

type OsrmRoute = {
  distance: number;
  duration: number;
  geometry: { coordinates: [number, number][] };
  risk_summary: RiskSummary;
};

const RISK_STYLE: Record<RiskSummary["risk_label"], string> = {
  LOW: "text-emerald-600",
  MEDIUM: "text-amber-600",
  HIGH: "text-red-600",
  UNKNOWN: "text-neutral-400",
};

export default function RoutePlannerPage() {
  const [origin, setOrigin] = useState<PlaceResult | null>(null);
  const [destination, setDestination] = useState<PlaceResult | null>(null);
  const [routes, setRoutes] = useState<OsrmRoute[] | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const findRoutes = async () => {
    if (!origin || !destination) return;
    setLoading(true);
    setError(null);
    setRoutes(null);
    try {
      const data = await fetchRoute({ lat: origin.lat, lon: origin.lon }, { lat: destination.lat, lon: destination.lon }, true);
      if (!data.routes || data.routes.length === 0) {
        setError("No route found between these two points.");
      } else {
        setRoutes(data.routes);
        setSelectedIdx(0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach the routing service.");
    } finally {
      setLoading(false);
    }
  };

  const selected = routes?.[selectedIdx];
  const geometry: [number, number][] | null = useMemo(
    () => selected?.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) ?? null,
    [selected]
  );

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-4 lg:px-8">
        <div className={`grid flex-1 items-start gap-5 ${panelOpen ? "lg:grid-cols-[350px_1fr]" : "lg:grid-cols-1"}`}>
          {/* Left panel: Route planner */}
          {panelOpen && (
            <div className="glass-panel-light flex flex-col gap-4 rounded-2xl p-4 shadow-sm lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto scrollbar-thin">
              {/* Header with left-collapse button */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <IconRoute className="h-4 w-4 text-teal-600" />
                  <h2 className="text-[15px] font-semibold text-neutral-900">Route planner</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="rounded-lg bg-[#edf6f5] p-1.5 text-teal-800 transition-colors hover:bg-teal-100"
                  title="Collapse panel to left"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              </div>

              {/* Form inputs */}
              <PlaceSearchInput label="Origin" value={origin} onSelect={(p) => { setOrigin(p); setRoutes(null); }} />
              <PlaceSearchInput label="Destination" value={destination} onSelect={(p) => { setDestination(p); setRoutes(null); }} />

              <button
                type="button"
                onClick={findRoutes}
                disabled={loading || !origin || !destination}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <IconRoute className="h-4 w-4" />
                <span>{loading ? "Routing…" : "Find routes"}</span>
              </button>

              {!origin || !destination ? (
                <p className="text-[11.5px] text-neutral-400">Search and pick both an origin and a destination.</p>
              ) : null}
              {error && <p className="text-[11.5px] text-red-600">{error}</p>}

              {/* Route results */}
              <div className="mt-1 flex flex-col gap-3">
                <div className="flex items-center justify-between rounded-xl bg-[#f4f8f7] px-4 py-3">
                  <span className="text-[13.5px] font-semibold text-neutral-800">Route results</span>
                </div>

                {routes && routes.length > 0 && (
                  <div className="flex flex-col gap-2.5">
                    {routes.map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedIdx(i)}
                        className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-all ${
                          i === selectedIdx
                            ? "border-teal-500 bg-teal-50/40 ring-1 ring-teal-500 shadow-sm"
                            : "border-neutral-200/80 bg-white hover:border-neutral-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-[13px] font-semibold text-neutral-900">Route {i + 1}</h3>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">Risk</span>
                            <span className={`text-[13px] font-bold ${RISK_STYLE[r.risk_summary.risk_label]}`}>
                              {r.risk_summary.risk_label}
                            </span>
                          </div>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-500">
                          <span className="flex items-center gap-1">
                            <IconMapPin className="h-3 w-3 text-neutral-400" /> {(r.distance / 1000).toFixed(1)} km
                          </span>
                          <span className="flex items-center gap-1">
                            <IconClock className="h-3 w-3 text-neutral-400" /> {Math.round(r.duration / 60)} min
                          </span>
                          <span className="flex items-center gap-1">
                            <IconTriangleAlert className="h-3 w-3 text-neutral-400" /> {r.risk_summary.high_risk_segments} high-risk
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Right side: Map */}
          <div className="glass-panel-light relative h-[calc(100vh-100px)] min-h-[580px] w-full overflow-hidden rounded-2xl shadow-sm">
            {!panelOpen && (
              <button
                type="button"
                onClick={() => setPanelOpen(true)}
                className="absolute left-4 top-4 z-[1000] flex items-center gap-2 rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-[13px] font-semibold text-neutral-800 shadow-md backdrop-blur transition-all hover:bg-white"
                title="Open Route planner"
              >
                <IconRoute className="h-4 w-4 text-teal-600" />
                <span>Route planner</span>
                <svg className="h-4 w-4 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            )}
            <RouteMapView origin={origin} destination={destination} geometry={geometry} />
          </div>
        </div>
      </div>
    </div>
  );
}