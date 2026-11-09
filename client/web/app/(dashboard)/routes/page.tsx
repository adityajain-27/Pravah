"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CommandNav } from "@/components/command/CommandNav";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import type { PlaceResult } from "@/lib/api/geocode";
import { fetchNormalOsrmRoute, fetchRoute } from "@/lib/api/router";
import { IconRoute } from "@/components/marketing/icons";
import { Chip } from "@/components/ui/ix";
import { useDashboardStore } from "@/store/dashboardStore";

const RouteMapView = dynamic(() => import("@/components/command/RouteMapView").then((m) => m.RouteMapView), {
  ssr: false,
  loading: () => <div className="ix-surface flex h-full w-full items-center justify-center text-[12.5px] text-[color:var(--ix-ink-3)]">Loading map…</div>,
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

const RISK_COLOR: Record<RiskSummary["risk_label"], string> = {
  LOW: "#16a34a",
  MEDIUM: "#d97706",
  HIGH: "#d92d20",
  UNKNOWN: "#64748b",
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

  const bestIdx = routes && routes.length > 1 ? routes.reduce((b, r, i, a) => (r.duration < a[b].duration ? i : b), 0) : -1;

  return (
    <div className="bg-command ix-root flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-4 py-4 lg:px-8">
        <div className={`grid flex-1 items-start gap-5 ${panelOpen ? "lg:grid-cols-[372px_minmax(0,1fr)]" : "lg:grid-cols-1"}`}>
          {panelOpen && (
            <aside className="ix-surface scrollbar-thin flex flex-col gap-4 p-[18px] lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="ix-eyebrow"><i />Routing</span>
                  <h1 className="mt-1 font-[family-name:var(--font-display)] text-[22px] font-bold tracking-tight text-[color:var(--ix-ink)]">Route planner</h1>
                  <p className="ix-hint mt-1">Disruption-aware routes, compared against a standard router.</p>
                </div>
                <button type="button" onClick={() => setPanelOpen(false)} className="ix-btn ix-btn-ghost !h-8 !w-8 !px-0" title="Collapse panel" aria-label="Collapse panel">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M15 19l-7-7 7-7" /></svg>
                </button>
              </div>

              <PlaceSearchInput label="Origin" value={origin} onSelect={(p) => { setOrigin(p); resetResults(); }} />
              <PlaceSearchInput label="Destination" value={destination} onSelect={(p) => { setDestination(p); resetResults(); }} />

              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={findRoutes} disabled={loading || comparing || !origin || !destination} className="ix-btn ix-btn-primary">
                  <IconRoute />{loading ? "Routing…" : "Find routes"}
                </button>
                <button type="button" onClick={compareRouters} disabled={loading || comparing || !origin || !destination} className="ix-btn ix-btn-quiet">
                  {comparing ? "Comparing…" : "Compare routers"}
                </button>
              </div>

              {(!origin || !destination) && <p className="ix-hint">Search and pick both an origin and a destination.</p>}
              {error && <div className="ix-alert !mb-0">{error}</div>}

              {mode === "compare" && (pravahRoute || normalRoute) && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-[12px] font-semibold text-[color:var(--ix-ink-2)]">Router comparison</p>
                  {pravahRoute && (
                    <RouteCard
                      active={selectedCompareRouter === "pravah"}
                      color="#0d9488"
                      title="Pravah router"
                      sub="Avoids active disruptions"
                      km={pravahRoute.distance / 1000}
                      dur={formatDuration(pravahRoute.duration)}
                      risk={pravahRoute.risk_summary}
                      onClick={() => setSelectedCompareRouter("pravah")}
                    />
                  )}
                  {normalRoute && (
                    <RouteCard
                      active={selectedCompareRouter === "normal"}
                      color="#4f46e5"
                      title="Standard router"
                      sub="Ignores active disruptions"
                      km={normalRoute.distance / 1000}
                      dur={`${formatDuration(normalRoute.duration)} baseline`}
                      badge="ETA only"
                      onClick={() => setSelectedCompareRouter("normal")}
                    />
                  )}
                </div>
              )}

              {mode === "standard" && routes && routes.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-[12px] font-semibold text-[color:var(--ix-ink-2)]">{routes.length} route{routes.length === 1 ? "" : "s"} found</p>
                  {routes.map((r, i) => (
                    <RouteCard
                      key={i}
                      active={i === selectedIdx}
                      color="#0d9488"
                      title={`Route ${i + 1}`}
                      sub={i === bestIdx ? "Fastest option" : undefined}
                      km={r.distance / 1000}
                      dur={formatDuration(r.duration)}
                      risk={r.risk_summary}
                      onClick={() => setSelectedIdx(i)}
                    />
                  ))}
                </div>
              )}
            </aside>
          )}

          <div className="ix-surface relative h-[calc(100vh-100px)] min-h-[580px] w-full overflow-hidden">
            {!panelOpen && (
              <button type="button" onClick={() => setPanelOpen(true)} className="ix-btn ix-btn-quiet absolute left-4 top-4 z-[1000]" title="Open route planner">
                <IconRoute /> Route planner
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

function RouteCard({
  active, color, title, sub, km, dur, risk, badge, onClick,
}: {
  active: boolean;
  color: string;
  title: string;
  sub?: string;
  km: number;
  dur: string;
  risk?: RiskSummary;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="rounded-2xl p-3.5 text-left transition-all"
      style={{
        background: active ? `color-mix(in srgb, ${color} 7%, white)` : "#fff",
        boxShadow: active ? `0 0 0 1.5px ${color}, 0 10px 22px -14px ${color}` : "0 0 0 1px var(--ix-line-strong)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
          <h3 className="truncate text-[13.5px] font-semibold text-[color:var(--ix-ink)]">{title}</h3>
        </div>
        {risk ? <Chip color={RISK_COLOR[risk.risk_label]}>{risk.risk_label.toLowerCase()} risk</Chip> : badge ? <Chip tone="violet" dot={false}>{badge}</Chip> : null}
      </div>
      {sub && <p className="mt-1 text-[11.5px] text-[color:var(--ix-ink-3)]">{sub}</p>}
      <div className="mt-3 flex items-end gap-5">
        <div>
          <div className="font-[family-name:var(--font-display)] text-[22px] font-bold leading-none tracking-tight tabular-nums text-[color:var(--ix-ink)]">{km.toFixed(1)}<small className="ml-1 text-[12px] font-semibold text-[color:var(--ix-ink-3)]">km</small></div>
        </div>
        <div className="text-[13px] font-semibold tabular-nums text-[color:var(--ix-ink-2)]">{dur}</div>
        {risk && <div className="ml-auto text-[11.5px] text-[color:var(--ix-ink-3)]">{risk.high_risk_segments} high-risk segments</div>}
      </div>
    </button>
  );
}