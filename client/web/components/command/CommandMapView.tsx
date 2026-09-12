"use client";

import { useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCommandCenterStore } from "@/store/commandCenterStore";
import { NETWORK_NODES, NER_CENTER } from "@/lib/network-nodes";
import type { SeverityLevel } from "@/lib/types/api";
import { IconLayers, IconMinus, IconPlus, IconLocate } from "@/components/marketing/icons";

type Layer = "hazards" | "vehicles" | "nodes";
const LAYERS: { id: Layer; label: string }[] = [
  { id: "hazards", label: "Hazards" },
  { id: "vehicles", label: "Convoys" },
  { id: "nodes", label: "Nodes" },
];

const SEVERITY_COLOR: Record<SeverityLevel, string> = {
  LOW: "#0284c7",
  MODERATE: "#d97706",
  HIGH: "#ea580c",
  CRITICAL: "#dc2626",
};

function divIcon(html: string, size: number) {
  return L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

function nodeIcon() {
  return divIcon(
    `<div style="width:10px;height:10px;border-radius:999px;background:#a3a3a3;box-shadow:0 0 0 3px rgba(255,255,255,0.9)"></div>`,
    10
  );
}
function vehicleIcon() {
  return divIcon(
    `<div style="width:24px;height:24px;border-radius:999px;background:#ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.18);display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb;color:#0d9488;font-size:13px">🚚</div>`,
    24
  );
}
function incidentIcon(severity: SeverityLevel, selected: boolean) {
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
      <button onClick={() => map.flyTo(NER_CENTER, 6.4)} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
        <IconLocate className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function CommandMapView() {
  const incidents = useCommandCenterStore((s) => s.incidents);
  const vehicles = useCommandCenterStore((s) => s.vehicles);
  const selectedId = useCommandCenterStore((s) => s.selectedIncidentId);
  const selectIncident = useCommandCenterStore((s) => s.selectIncident);

  const [active, setActive] = useState<Set<Layer>>(new Set(["hazards", "vehicles", "nodes"]));
  const toggle = (l: Layer) =>
    setActive((prev) => {
      const next = new Set(prev);
      next.has(l) ? next.delete(l) : next.add(l);
      return next;
    });

  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== "RESOLVED" && i.latitude != null && i.longitude != null),
    [incidents]
  );

  return (
    <div className="glass-panel-light relative h-full w-full overflow-hidden rounded-2xl">
      <MapContainer center={NER_CENTER} zoom={6.4} zoomControl={false} className="h-full w-full" style={{ background: "#eaf1ec" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <ZoomControls />

        {active.has("nodes") &&
          NETWORK_NODES.map((n) => (
            <Marker key={n.id} position={[n.lat, n.lon]} icon={nodeIcon()}>
              <Popup>
                <div className="text-[12px] font-medium">{n.name}</div>
                <div className="text-[11px] text-neutral-500">{n.district}, {n.state}</div>
              </Popup>
            </Marker>
          ))}

        {active.has("vehicles") &&
          vehicles.map((v) => (
            <Marker key={v.vehicle_id} position={[v.current_lat, v.current_lon]} icon={vehicleIcon()}>
              <Popup>
                <div className="text-[12px] font-medium">{v.vehicle_id} — {v.status}</div>
                <div className="text-[11px] text-neutral-500">{v.cargo_description}</div>
              </Popup>
            </Marker>
          ))}

        {active.has("hazards") &&
          activeIncidents.map((inc) => (
            <Marker
              key={inc.incident_id}
              position={[inc.latitude as number, inc.longitude as number]}
              icon={incidentIcon(inc.severity, inc.incident_id === selectedId)}
              eventHandlers={{ click: () => selectIncident(inc.incident_id === selectedId ? null : inc.incident_id) }}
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