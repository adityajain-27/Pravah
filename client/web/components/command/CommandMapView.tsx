"use client";

import { useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useDashboardStore } from "@/store/dashboardStore";
import { pointCoords, type Severity } from "@/lib/types/api";
import { IconLayers, IconMinus, IconPlus, IconLocate } from "@/components/marketing/icons";

// NER_CENTER replaces the old lib/network-nodes.ts hardcoded node list —
// that file plotted 14 hand-coded coordinates as if they were real network
// nodes, which the spec explicitly forbids. This is just a map-view default
// center (Guwahati), not a data layer. A real node/settlement layer needs
// the /zones and /settlements read routes that don't exist yet (Phase 2).
const NER_CENTER: [number, number] = [26.1445, 91.7362];

type Layer = "hazards";
const LAYERS: { id: Layer; label: string }[] = [{ id: "hazards", label: "Disruptions" }];

const SEVERITY_COLOR: Record<Severity, string> = {
  unknown: "#9ca3af",
  low: "#0284c7",
  medium: "#d97706",
  high: "#ea580c",
  critical: "#dc2626",
};

function divIcon(html: string, size: number) {
  return L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

function incidentIcon(severity: Severity, selected: boolean) {
  const c = SEVERITY_COLOR[severity];
  return divIcon(
    `<div style="width:26px;height:26px;border-radius:999px;background:${c};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.25);border:2px solid ${selected ? "#111827" : "#ffffff"};color:white;font-size:13px;font-weight:700">!</div>`,
    26
  );
}

function ZoomControls() {
  const map = useMap();
  return (
    <div className="absolute right-4 top-4 z-[1000] flex flex-col gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-neutral-200">
      <button onClick={() => map.zoomIn()} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
        <IconPlus className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => map.zoomOut()} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
        <IconMinus className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => map.flyTo(NER_CENTER, 7.5)} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
        <IconLocate className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function CommandMapView() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);

  const [active, setActive] = useState<Set<Layer>>(new Set(["hazards"]));
  const toggle = (l: Layer) =>
    setActive((prev) => {
      const next = new Set(prev);
      next.has(l) ? next.delete(l) : next.add(l);
      return next;
    });

  const plottable = useMemo(
    () => disruptions.map((d) => ({ d, coords: pointCoords(d.geom) })).filter((x) => x.coords),
    [disruptions]
  );

  return (
    <div className="glass-panel-light relative h-full w-full overflow-hidden rounded-2xl">
      <MapContainer 
        center={NER_CENTER} 
        zoom={7.5} 
        minZoom={6}
        maxBounds={[[21.5, 88.0], [29.5, 97.5]]}
        maxBoundsViscosity={1.0}
        zoomControl={false} 
        className="h-full w-full" 
        style={{ background: "#eaf1ec" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <ZoomControls />

        {active.has("hazards") &&
          plottable.map(({ d, coords }) => (
            <Marker
              key={d.disruption_id}
              position={[coords!.lat, coords!.lon]}
              icon={incidentIcon(d.severity, d.disruption_id === selectedId)}
              eventHandlers={{ click: () => selectDisruption(d.disruption_id === selectedId ? null : d.disruption_id) }}
            />
          ))}
      </MapContainer>

      <div className="pointer-events-none absolute inset-0">
        <div className="pointer-events-auto absolute left-4 top-4 z-[1000] flex items-center gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-neutral-200">
          <IconLayers className="ml-2 h-3.5 w-3.5 text-neutral-400" />
          {LAYERS.map((l) => (
            <button
              key={l.id}
              onClick={() => toggle(l.id)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${
                active.has(l.id) ? "bg-teal-600 text-white" : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
