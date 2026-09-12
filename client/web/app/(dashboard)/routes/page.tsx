"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CommandNav } from "@/components/command/CommandNav";
import { PlaceSearchInput } from "@/components/command/PlaceSearchInput";
import type { PlaceResult } from "@/lib/api/geocode";
import { fetchRoute } from "@/lib/api/client";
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
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <h1 className="text-[20px] font-semibold text-neutral-900">Route planner</h1>
        <p className="mt-0.5 text-[13px] text-neutral-500">Search any place in the North East — truck-aware routing, risk-annotated live.</p>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[340px_1fr]">
          <div className="glass-panel-light flex flex-col gap-4 rounded-2xl p-4">
            <PlaceSearchInput label="Origin" value={origin} onSelect={(p) => { setOrigin(p); setRoutes(null); }} />
            <PlaceSearchInput label="Destination" value={destination} onSelect={(p) => { setDestination(p); setRoutes(null); }} />

            <button
              onClick={findRoutes}
              disabled={loading || !origin || !destination}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-full bg-teal-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconRoute className="h-3.5 w-3.5" /> {loading ? "Routing…" : "Find routes"}
            </button>
            {!origin || !destination ? (
              <p className="text-[11.5px] text-neutral-400">Search and pick both an origin and a destination.</p>
            ) : null}
            {error && <p className="text-[11.5px] text-red-600">{error}</p>}
          </div>

          <div className="flex flex-col gap-4">
            <div className="glass-panel-light h-[300px] overflow-hidden rounded-2xl">
              <RouteMapView origin={origin} destination={destination} geometry={geometry} />
            </div>

            {!routes && !loading && (
              <div className="glass-panel-light rounded-2xl px-6 py-10 text-center text-[13px] text-neutral-400">
                Search an origin and destination, then find routes.
              </div>
            )}

            {routes && routes.length > 0 && (
              <div className="flex flex-col gap-3">
                {routes.map((r, i) => (
                  <button key={i} onClick={() => setSelectedIdx(i)} className={`glass-panel-light flex flex-col gap-2 rounded-2xl p-4 text-left transition-colors sm:flex-row sm:items-center sm:justify-between ${i === selectedIdx ? "ring-2 ring-teal-300" : ""}`}>
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-neutral-900">Route {i + 1}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                        <span className="flex items-center gap-1"><IconMapPin className="h-3 w-3" /> {(r.distance / 1000).toFixed(1)} km</span>
                        <span className="flex items-center gap-1"><IconClock className="h-3 w-3" /> {Math.round(r.duration / 60)} min</span>
                        <span className="flex items-center gap-1"><IconTriangleAlert className="h-3 w-3" /> {r.risk_summary.high_risk_segments} high-risk segments</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                      <span className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">Risk</span>
                      <span className={`text-[15px] font-bold ${RISK_STYLE[r.risk_summary.risk_label]}`}>{r.risk_summary.risk_label}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}