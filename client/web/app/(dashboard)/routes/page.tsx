"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CommandNav } from "@/components/command/CommandNav";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import type { PlaceResult } from "@/lib/api/geocode";
import { fetchNormalOsrmRoute, fetchRoute } from "@/lib/api/router";
import { IconRoute, IconClock, IconTriangleAlert, IconMapPin } from "@/components/marketing/icons";
import { useDashboardStore } from "@/store/dashboardStore";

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
  risk_summary?: RiskSummary;
};

const RISK_STYLE: Record<RiskSummary["risk_label"], string> = {
  LOW: "text-emerald-600",
  MEDIUM: "text-amber-600",
  HIGH: "text-red-600",
  UNKNOWN: "text-neutral-400",
};

function formatDuration(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export default function RoutePlannerPage() {
  const connect = useDashboardStore((s) => s.connect);

  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  const [origin, setOrigin] = useState<PlaceResult | null>(null);
  const [destination, setDestination] = useState<PlaceResult | null>(null);

  // Mode: "standard" (Find routes) or "compare" (Pravah vs Normal router)
  const [mode, setMode] = useState<"standard" | "compare">("standard");

  // Standard mode state
  const [routes, setRoutes] = useState<OsrmRoute[] | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Compare mode state
  const [pravahRoute, setPravahRoute] = useState<OsrmRoute | null>(null);
  const [normalRoute, setNormalRoute] = useState<OsrmRoute | null>(null);
  const [selectedCompareRouter, setSelectedCompareRouter] = useState<"pravah" | "normal">("pravah");

  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const resetResults = () => {
    setRoutes(null);
    setPravahRoute(null);
    setNormalRoute(null);
    setError(null);
  };

  const findRoutes = async () => {
    if (!origin || !destination) return;
    setMode("standard");
    setLoading(true);
    setError(null);
    setRoutes(null);
    try {
      const data = await fetchRoute(
        { lat: origin.lat, lon: origin.lon },
        { lat: destination.lat, lon: destination.lon },
        true
      );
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

  const compareRouters = async () => {
    if (!origin || !destination) return;
    setMode("compare");
    setComparing(true);
    setError(null);
    setPravahRoute(null);
    setNormalRoute(null);
    try {
      const fromPt = { lat: origin.lat, lon: origin.lon };
      const toPt = { lat: destination.lat, lon: destination.lon };
      const [pravahData, normalData] = await Promise.all([
        fetchRoute(fromPt, toPt, false),
        fetchNormalOsrmRoute(fromPt, toPt),
      ]);
      const pRoute: OsrmRoute | null = pravahData?.routes?.[0] ?? null;
      const nRoute: OsrmRoute | null = normalData?.routes?.[0] ?? null;
      if (!pRoute && !nRoute) {
        setError("Neither router returned a valid route between these points.");
      } else {
        setPravahRoute(pRoute);
        setNormalRoute(nRoute);
        setSelectedCompareRouter("pravah");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to compare routers.");
    } finally {
      setComparing(false);
    }
  };

  const selectedStandard = routes?.[selectedIdx];

  const pravahCoords: [number, number][] | null = useMemo(
    () => pravahRoute?.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) ?? null,
    [pravahRoute]
  );

  const normalCoords: [number, number][] | null = useMemo(
    () => normalRoute?.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) ?? null,
    [normalRoute]
  );

  const standardCoords: [number, number][] | null = useMemo(
    () => selectedStandard?.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]) ?? null,
    [selectedStandard]
  );

  // Determine active & secondary map geometries based on current mode
  const activeGeometry =
    mode === "compare"
      ? selectedCompareRouter === "pravah"
        ? pravahCoords
        : normalCoords
      : standardCoords;

  const secondaryGeometry =
    mode === "compare"
      ? selectedCompareRouter === "pravah"
        ? normalCoords
        : pravahCoords
      : null;

  const activeColor =
    mode === "compare" && selectedCompareRouter === "normal" ? "#4f46e5" : "#0d9488";

  const secondaryColor =
    mode === "compare"
      ? selectedCompareRouter === "pravah"
        ? "#4f46e5"
        : "#0d9488"
      : "#94a3b8";

  const secondaryLabel =
    mode === "compare"
      ? selectedCompareRouter === "pravah"
        ? "2. Normal router's path (Public OSRM)"
        : "1. Pravah's router's path"
      : "Previous route";

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-4 lg:px-8">
        <div className={`grid flex-1 items-start gap-5 ${panelOpen ? "lg:grid-cols-[365px_1fr]" : "lg:grid-cols-1"}`}>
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
              <PlaceSearchInput label="Origin" value={origin} onSelect={(p) => { setOrigin(p); resetResults(); }} />
              <PlaceSearchInput label="Destination" value={destination} onSelect={(p) => { setDestination(p); resetResults(); }} />

              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={findRoutes}
                  disabled={loading || comparing || !origin || !destination}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <IconRoute className="h-4 w-4" />
                  <span>{loading ? "Routing…" : "Find routes"}</span>
                </button>

                <button
                  type="button"
                  onClick={compareRouters}
                  disabled={loading || comparing || !origin || !destination}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-[13px] font-semibold text-indigo-700 shadow-xs transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>{comparing ? "Comparing…" : "Compare"}</span>
                </button>
              </div>

              {!origin || !destination ? (
                <p className="text-[11.5px] text-neutral-400">Search and pick both an origin and a destination.</p>
              ) : null}
              {error && <p className="text-[11.5px] text-red-600">{error}</p>}

              {/* Compare mode results */}
              {mode === "compare" && (pravahRoute || normalRoute) && (
                <div className="mt-1 flex flex-col gap-3">
                  <div className="flex items-center justify-between rounded-xl bg-[#f4f8f7] px-4 py-3">
                    <span className="text-[13.5px] font-semibold text-neutral-800">Router comparison</span>
                    <span className="text-[11px] font-medium text-neutral-500">Click to inspect</span>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {/* Option 1: Pravah's router's path */}
                    {pravahRoute && (
                      <button
                        type="button"
                        onClick={() => setSelectedCompareRouter("pravah")}
                        className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-all ${
                          selectedCompareRouter === "pravah"
                            ? "border-teal-600 bg-teal-50/50 ring-1 ring-teal-600 shadow-sm"
                            : "border-neutral-200/80 bg-white hover:border-neutral-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-teal-600" />
                            <h3 className="text-[13px] font-semibold text-neutral-900">
                              1. Pravah&apos;s router&apos;s path
                            </h3>
                          </div>
                          {pravahRoute.risk_summary && (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">Risk</span>
                              <span className={`text-[12px] font-bold ${RISK_STYLE[pravahRoute.risk_summary.risk_label]}`}>
                                {pravahRoute.risk_summary.risk_label}
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="text-[11px] text-neutral-500">
                          Disruption-aware custom OSRM (`router.pravah-ner.tech`)
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-600">
                          <span className="flex items-center gap-1 font-medium">
                            <IconMapPin className="h-3 w-3 text-teal-600" /> {(pravahRoute.distance / 1000).toFixed(1)} km
                          </span>
                          <span className="flex items-center gap-1 font-medium">
                            <IconClock className="h-3 w-3 text-teal-600" /> {formatDuration(pravahRoute.duration)}
                          </span>
                          {pravahRoute.risk_summary && (
                            <span className="flex items-center gap-1">
                              <IconTriangleAlert className="h-3 w-3 text-neutral-400" /> {pravahRoute.risk_summary.high_risk_segments} high-risk
                            </span>
                          )}
                        </div>
                      </button>
                    )}

                    {/* Option 2: Normal router's path */}
                    {normalRoute && (
                      <button
                        type="button"
                        onClick={() => setSelectedCompareRouter("normal")}
                        className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-all ${
                          selectedCompareRouter === "normal"
                            ? "border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600 shadow-sm"
                            : "border-neutral-200/80 bg-white hover:border-neutral-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600" />
                            <h3 className="text-[13px] font-semibold text-neutral-900">
                              2. Normal router&apos;s path
                            </h3>
                          </div>
                          <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            ETA-only
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-500">
                          Standard public OSRM (ignores active disruptions)
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-600">
                          <span className="flex items-center gap-1 font-medium">
                            <IconMapPin className="h-3 w-3 text-indigo-600" /> {(normalRoute.distance / 1000).toFixed(1)} km
                          </span>
                          <span className="flex items-center gap-1 font-medium">
                            <IconClock className="h-3 w-3 text-indigo-600" /> {formatDuration(normalRoute.duration)} (baseline)
                          </span>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Standard mode Route results */}
              {mode === "standard" && (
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
                            {r.risk_summary && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">Risk</span>
                                <span className={`text-[13px] font-bold ${RISK_STYLE[r.risk_summary.risk_label]}`}>
                                  {r.risk_summary.risk_label}
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-500">
                            <span className="flex items-center gap-1">
                              <IconMapPin className="h-3 w-3 text-neutral-400" /> {(r.distance / 1000).toFixed(1)} km
                            </span>
                            <span className="flex items-center gap-1">
                              <IconClock className="h-3 w-3 text-neutral-400" /> {formatDuration(r.duration)}
                            </span>
                            {r.risk_summary && (
                              <span className="flex items-center gap-1">
                                <IconTriangleAlert className="h-3 w-3 text-neutral-400" /> {r.risk_summary.high_risk_segments} high-risk
                              </span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
            <RouteMapView
              origin={origin}
              destination={destination}
              geometry={activeGeometry}
              plannedGeometry={secondaryGeometry}
              activeColor={activeColor}
              plannedColor={secondaryColor}
              plannedLabel={secondaryLabel}
            />
          </div>
        </div>
      </div>
    </div>
  );
}