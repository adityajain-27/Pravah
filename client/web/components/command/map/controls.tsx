"use client";

import { useEffect, useRef, useState } from "react";
import { TileLayer } from "react-leaflet";
import type { RiskHorizon, RiskType } from "@/lib/types/api";
import { rainIntensity, type WeatherNow } from "@/lib/api/weather";
import type { DistrictAccessibility } from "@/lib/types/api";
import { BASEMAPS, BASEMAP_ORDER, type Basemap, type BasemapId } from "./basemaps";
import { ALERT_COLOR, BAND_COLOR, REPORT_COLOR, SEVERITY_COLOR, TYPE_LABEL, glyph } from "./icons";
import type { RadarState } from "./useMapData";

export type Lens = "ops" | "weather" | "risk" | "access";
export type LayerId = "hazards" | "reports" | "alerts" | "roads" | "risk" | "districts" | "weather" | "radar" | "dispatch";

export const LENSES: { id: Lens; label: string; icon: string; hint: string; layers: LayerId[] }[] = [
  { id: "ops", label: "Operations", icon: "road_damage", hint: "Disruptions, reports, alerts, dispatch", layers: ["hazards", "reports", "alerts", "roads", "dispatch"] },
  { id: "weather", label: "Weather", icon: "rain", hint: "Live radar and district conditions", layers: ["weather", "radar", "alerts", "hazards"] },
  { id: "risk", label: "Risk", icon: "landslide", hint: "Model forecast on the road network", layers: ["risk", "roads", "hazards", "alerts"] },
  { id: "access", label: "Access", icon: "hq", hint: "District reachability and supply gaps", layers: ["districts", "roads", "hazards", "dispatch"] },
];

export const LAYER_META: Record<LayerId, { label: string; color: string }> = {
  hazards: { label: "Disruptions", color: SEVERITY_COLOR.high },
  reports: { label: "Field reports", color: REPORT_COLOR.pending },
  alerts: { label: "Alerts (SACHET)", color: ALERT_COLOR.warning ?? "#ea580c" },
  roads: { label: "Road status", color: "#dc2626" },
  risk: { label: "Risk forecast", color: "#d97706" },
  districts: { label: "District access", color: BAND_COLOR.good },
  weather: { label: "Weather", color: "#2563eb" },
  radar: { label: "Rain radar", color: "#0ea5e9" },
  dispatch: { label: "Dispatch", color: "#7c3aed" },
};

const GROUPS: { title: string; ids: LayerId[] }[] = [
  { title: "Incidents", ids: ["hazards", "reports", "alerts"] },
  { title: "Network", ids: ["roads", "risk", "districts", "dispatch"] },
  { title: "Environment", ids: ["weather", "radar"] },
];

const Ico = ({ name, size = 14, sw = 2 }: { name: string; size?: number; sw?: number }) => (
  <span className="inline-flex shrink-0" dangerouslySetInnerHTML={{ __html: glyph(name, size, sw) }} />
);

const panel = "rounded-2xl bg-white/95 shadow-lg ring-1 ring-neutral-200/80 backdrop-blur";

/* ------------------------------------------------------------- basemap */

export function BasemapLayer({ basemap }: { basemap: Basemap }) {
  return (
    <>
      <TileLayer
        key={basemap.id}
        url={basemap.url}
        attribution={basemap.attribution}
        maxZoom={basemap.maxZoom}
        maxNativeZoom={basemap.maxNativeZoom}
        subdomains={basemap.subdomains ?? "abc"}
      />
      {basemap.overlays?.map((u, i) => (
        <TileLayer key={`${basemap.id}-o${i}`} url={u} maxZoom={basemap.maxZoom} maxNativeZoom={basemap.maxNativeZoom} zIndex={5} />
      ))}
    </>
  );
}

export function resolveBasemap(id: BasemapId, isDay: boolean | null): Basemap {
  if (id !== "auto") return BASEMAPS[id];
  return isDay === false ? BASEMAPS.dark : BASEMAPS.streets;
}

/* ---------------------------------------------------------------- lens */

export function LensBar({ lens, onLens }: { lens: Lens; onLens: (l: Lens) => void }) {
  return (
    <div className={`${panel} flex items-center gap-0.5 p-1`} role="tablist" aria-label="Map view">
      {LENSES.map((l) => (
        <button
          key={l.id}
          role="tab"
          aria-selected={lens === l.id}
          title={l.hint}
          onClick={() => onLens(l.id)}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${
            lens === l.id ? "bg-neutral-900 text-white" : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          }`}
        >
          <Ico name={l.icon} size={13} />
          <span className="hidden sm:inline">{l.label}</span>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- layer + base */

export function LayerMenu({
  active, counts, onToggle, basemapId, onBasemap, autoIsNight,
}: {
  active: Set<LayerId>;
  counts: Partial<Record<LayerId, number | null>>;
  onToggle: (l: LayerId) => void;
  basemapId: BasemapId;
  onBasemap: (b: BasemapId) => void;
  autoIsNight: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape so the menu never lingers over the map.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrap}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`${panel} flex h-9 items-center gap-1.5 px-3 text-[11.5px] font-semibold ${open ? "text-teal-700" : "text-neutral-600 hover:text-neutral-900"}`}
        aria-expanded={open}
      >
        <Ico name="layers" size={14} /> Layers
        <span className="rounded-full bg-neutral-900 px-1.5 text-[10px] text-white">{active.size}</span>
      </button>
      {open && (
        <div
          className={`${panel} scrollbar-thin absolute left-0 top-11 z-[1100] w-[264px] overflow-y-auto overscroll-contain p-3`}
          style={{ maxHeight: "max(240px, calc(100dvh - 24rem))" }}
          data-lenis-prevent
        >
          {GROUPS.map((g) => (
            <div key={g.title} className="mb-2.5">
              <p className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">{g.title}</p>
              <ul className="flex flex-col">
                {g.ids.map((id) => {
                  const on = active.has(id);
                  const n = counts[id];
                  return (
                    <li key={id}>
                      <button onClick={() => onToggle(id)} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[12px] text-neutral-700 hover:bg-neutral-100">
                        <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ background: on ? LAYER_META[id].color : "#d4d4d8" }} />
                        <span className={`flex-1 ${on ? "font-semibold text-neutral-900" : ""}`}>{LAYER_META[id].label}</span>
                        {n != null && <span className="text-[10.5px] tabular-nums text-neutral-400">{n}</span>}
                        <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? "bg-teal-600" : "bg-neutral-300"}`}>
                          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? "left-3.5" : "left-0.5"}`} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">Basemap</p>
          <div className="grid grid-cols-5 gap-1.5">
            {(["auto", ...BASEMAP_ORDER] as BasemapId[]).map((id) => {
              const b = id === "auto" ? (autoIsNight ? BASEMAPS.dark : BASEMAPS.streets) : BASEMAPS[id];
              return (
                <button key={id} onClick={() => onBasemap(id)} className="group flex flex-col items-center gap-1" title={id === "auto" ? "Follows day / night at the district weather stations" : b.label}>
                  <span className={`h-9 w-full rounded-lg ring-2 transition ${basemapId === id ? "ring-teal-600" : "ring-transparent group-hover:ring-neutral-300"}`} style={{ background: b.swatch }} />
                  <span className={`text-[9.5px] ${basemapId === id ? "font-bold text-neutral-900" : "text-neutral-500"}`}>{id === "auto" ? "Auto" : b.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- radar */

export function RadarBar({ radar }: { radar: RadarState }) {
  const f = radar.frames[radar.idx];
  if (radar.frames.length === 0)
    return (
      <div className={`${panel} px-3 py-2 text-[11px] text-neutral-500`}>
        {radar.loading ? "Loading radar…" : radar.error ? "Radar unavailable right now." : "No radar frames."}
      </div>
    );
  const t = f ? new Date(f.time * 1000) : null;
  return (
    <div className={`${panel} flex w-[min(420px,calc(100vw-2rem))] items-center gap-3 px-3 py-2`}>
      <button
        onClick={() => radar.setPlaying(!radar.playing)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white"
        aria-label={radar.playing ? "Pause radar" : "Play radar"}
      >
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor">{radar.playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4l13 8-13 8z" />}</svg>
      </button>
      <input
        type="range"
        min={0}
        max={radar.frames.length - 1}
        value={radar.idx}
        onChange={(e) => radar.setIdx(Number(e.target.value))}
        className="h-1 flex-1 accent-sky-600"
        aria-label="Radar time"
      />
      <div className="w-[86px] text-right leading-tight">
        <p className="text-[11.5px] font-semibold tabular-nums text-neutral-900">{t ? t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</p>
        <p className={`text-[9.5px] font-semibold uppercase tracking-wider ${f?.nowcast ? "text-amber-600" : "text-sky-600"}`}>{f?.nowcast ? "Forecast" : "Observed"}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- weather card */

function Row({ k, v, sub, onClick }: { k: string; v: string; sub?: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} disabled={!onClick} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-1.5 py-1 text-left enabled:hover:bg-neutral-100">
      <span className="text-[10.5px] text-neutral-400">{k}</span>
      <span className="min-w-0 text-right"><span className="block truncate text-[12px] font-semibold text-neutral-900">{v}</span>{sub && <span className="block text-[10px] text-neutral-500">{sub}</span>}</span>
    </button>
  );
}

export function WeatherCard({
  weather, districts, status, onFly,
}: {
  weather: WeatherNow[];
  districts: DistrictAccessibility[];
  status: { loading: boolean; error: string | null; pointCount: number };
  onFly: (lat: number, lon: number) => void;
}) {
  if (weather.length === 0)
    return (
      <div className={`${panel} w-[236px] px-3.5 py-3 text-[11.5px] text-neutral-500`}>
        {status.pointCount === 0 ? "No districts with coordinates from the server yet." : status.loading ? "Fetching conditions…" : status.error ? "Weather service unreachable." : "No data."}
      </div>
    );
  const name = new Map(districts.map((d) => [String(d.district_id), d]));
  const wettest = [...weather].sort((a, b) => b.rainMm - a.rainMm || b.rain24Mm - a.rain24Mm)[0];
  const windiest = [...weather].sort((a, b) => b.gustKmh - a.gustKmh)[0];
  const raining = weather.filter((w) => rainIntensity(w.rainMm) !== "none").length;
  const hottest = Math.max(...weather.map((w) => w.tempC));
  const coldest = Math.min(...weather.map((w) => w.tempC));
  const wd = name.get(String(wettest.id));
  const gd = name.get(String(windiest.id));
  return (
    <div className={`${panel} w-[236px] px-3 py-2.5`}>
      <p className="px-1.5 pb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">Region now · {weather.length} stations</p>
      <Row k="Raining at" v={`${raining} of ${weather.length}`} />
      <Row k="Wettest" v={wd?.name ?? "—"} sub={`${wettest.rainMm.toFixed(1)} mm/h · ${wettest.rain24Mm.toFixed(0)} mm next 24 h`} onClick={wd?.hq ? () => onFly(wd.hq!.lat, wd.hq!.lon) : undefined} />
      <Row k="Strongest gusts" v={gd?.name ?? "—"} sub={`${Math.round(windiest.gustKmh)} km/h`} onClick={gd?.hq ? () => onFly(gd.hq!.lat, gd.hq!.lon) : undefined} />
      <Row k="Temperature" v={`${Math.round(coldest)}° – ${Math.round(hottest)}°C`} />
    </div>
  );
}

/* ------------------------------------------------------------- risk bar */

const RISK_TYPES: { id: RiskType | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "landslide", label: "Landslide" },
  { id: "flood", label: "Flood" },
  { id: "congestion", label: "Congestion" },
];

export function RiskBar({
  horizon, onHorizon, type, onType,
}: { horizon: RiskHorizon; onHorizon: (h: RiskHorizon) => void; type: RiskType | undefined; onType: (t: RiskType | undefined) => void }) {
  return (
    <div className={`${panel} flex flex-wrap items-center gap-2 p-1.5`}>
      <div className="flex rounded-xl bg-neutral-100 p-0.5">
        {(["24h", "72h"] as RiskHorizon[]).map((h) => (
          <button key={h} onClick={() => onHorizon(h)} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${horizon === h ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}>{h}</button>
        ))}
      </div>
      <div className="flex gap-0.5">
        {RISK_TYPES.map((r) => (
          <button key={r.label} onClick={() => onType(r.id)} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${type === r.id ? "bg-amber-500 text-white" : "text-neutral-500 hover:bg-neutral-100"}`}>{r.label}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- legend */

function Dot({ c, t, ring }: { c: string; t: string; ring?: boolean }) {
  return (
    <li className="flex items-center gap-2 text-[10.5px] text-neutral-600">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: ring ? "transparent" : c, border: ring ? `2px dashed ${c}` : undefined }} />{t}
    </li>
  );
}

export function Legend({ lens, active }: { lens: Lens; active: Set<LayerId> }) {
  return (
    <div className={`${panel} w-[196px] px-3 py-2.5`}>
      {(active.has("hazards") || active.has("reports")) && (
        <>
          <p className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">Severity</p>
          <ul className="mb-2 grid grid-cols-2 gap-x-2 gap-y-1">
            {(["critical", "high", "medium", "low"] as const).map((s) => <Dot key={s} c={SEVERITY_COLOR[s]} t={s[0].toUpperCase() + s.slice(1)} />)}
          </ul>
          <ul className="mb-2 flex flex-col gap-1">
            <Dot c="#64748b" t="Dashed = monitoring" ring />
            <Dot c="#94a3b8" t="Faded = resolved" />
          </ul>
        </>
      )}
      {active.has("reports") && (
        <ul className="mb-2 flex flex-col gap-1">
          <Dot c={REPORT_COLOR.pending} t="Report · pending review" />
          <Dot c={REPORT_COLOR.confirmed} t="Report · confirmed" />
        </ul>
      )}
      {active.has("districts") && (
        <>
          <p className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">District access</p>
          <ul className="mb-2 grid grid-cols-2 gap-x-2 gap-y-1">
            {(["good", "degraded", "poor", "isolated"] as const).map((b) => <Dot key={b} c={BAND_COLOR[b]} t={b[0].toUpperCase() + b.slice(1)} />)}
          </ul>
        </>
      )}
      {active.has("weather") && (
        <ul className="mb-2 flex flex-col gap-1">
          <Dot c="#94a3b8" t="Dry / drizzle" />
          <Dot c="#2563eb" t="Moderate rain ≥ 2.5 mm/h" />
          <Dot c="#7c3aed" t="Heavy rain ≥ 7.5 mm/h" />
        </ul>
      )}
      {active.has("risk") && (
        <div>
          <p className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-neutral-400">Failure probability</p>
          <div className="h-1.5 rounded-full" style={{ background: "linear-gradient(90deg,#16a34a,#eab308,#f97316,#dc2626)" }} />
          <div className="mt-0.5 flex justify-between text-[9px] text-neutral-400"><span>20%</span><span>100%</span></div>
        </div>
      )}
      {lens === "ops" && !active.has("hazards") && !active.has("reports") && <p className="text-[10.5px] text-neutral-400">Turn on a layer to see its key.</p>}
      <span className="sr-only">{Object.keys(TYPE_LABEL).length} incident types</span>
    </div>
  );
}