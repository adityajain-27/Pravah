import L from "leaflet";
import type { AccessibilityBand, AlertSeverity, DisruptionOrReportType, DisruptionStatus, FieldReportStatus, Severity } from "@/lib/types/api";
import { rainIntensity, type WeatherKind } from "@/lib/api/weather";

/* ---------------------------------------------------------------- palette */

export const SEVERITY_COLOR: Record<Severity, string> = {
  unknown: "#94a3b8",
  low: "#0284c7",
  medium: "#d97706",
  high: "#ea580c",
  critical: "#dc2626",
};

export const ALERT_COLOR: Record<AlertSeverity, string> = {
  info: "#0284c7",
  warning: "#d97706",
  critical: "#dc2626",
  emergency: "#7c1d3f",
};

export const REPORT_COLOR: Record<FieldReportStatus, string> = {
  pending: "#d97706",
  confirmed: "#0d9488",
  rejected: "#94a3b8",
};

export const BAND_COLOR: Record<AccessibilityBand, string> = {
  good: "#10b981",
  degraded: "#f59e0b",
  poor: "#ea580c",
  isolated: "#dc2626",
};

/* ----------------------------------------------------------------- glyphs */
// 24x24, stroke-only so they take the badge's text colour.

const G: Record<string, string> = {
  landslide: '<path d="M3 20l6.5-10.5 3.5 4.5 2.2-3L21 20z"/><circle cx="17.5" cy="5.5" r="1.3"/><circle cx="13.4" cy="3.8" r="1"/><circle cx="20" cy="9" r="0.9"/>',
  flood: '<path d="M2 8.5c2 0 2.5-1.5 5-1.5s3 1.5 5 1.5 2.5-1.5 5-1.5 3 1.5 5 1.5"/><path d="M2 13.5c2 0 2.5-1.5 5-1.5s3 1.5 5 1.5 2.5-1.5 5-1.5 3 1.5 5 1.5"/><path d="M2 18.5c2 0 2.5-1.5 5-1.5s3 1.5 5 1.5 2.5-1.5 5-1.5 3 1.5 5 1.5"/>',
  road_damage: '<path d="M6 21L9.5 3M18 21L14.5 3"/><path d="M8 14l3-1.8 1.6 3L16 13"/><path d="M12 6v1.5"/>',
  bridge_damage: '<path d="M2 15.5h20"/><path d="M4 15.5V10M20 15.5V10"/><path d="M4 10c4.5 0 4.5 4.5 8 4.5S15.5 10 20 10"/><path d="M7.5 15.5v4M16.5 15.5v4"/>',
  congestion: '<rect x="2.5" y="10" width="8.5" height="5.5" rx="1.6"/><rect x="13" y="10" width="8.5" height="5.5" rx="1.6"/><circle cx="5.5" cy="17.8" r="1.1"/><circle cx="18.5" cy="17.8" r="1.1"/>',
  road_blockage: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  traffic_disruption: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.2M12 17v.4"/>',
  other: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4v.4"/>',
  camera: '<path d="M3.5 8h3.5l1.8-2.2h6.4L17 8h3.5v11h-17z"/><circle cx="12" cy="13.4" r="3.6"/>',
  bell: '<path d="M6 17v-6a6 6 0 0112 0v6l2 2H4z"/><path d="M10 21.5h4"/>',
  hq: '<path d="M4 21V9.5L12 4l8 5.5V21z"/><path d="M10 21v-6h4v6"/>',
  truck: '<path d="M2.5 6.5h11v10h-11z"/><path d="M13.5 10h4.2l3 3.2v3.3h-7.2z"/><circle cx="7" cy="17.5" r="1.7"/><circle cx="17" cy="17.5" r="1.7"/>',
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  night: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  cloud: '<path d="M7 18.5a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 18.5z"/>',
  fog: '<path d="M7 13a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 13z"/><path d="M4 17h16M7 20.5h10"/>',
  drizzle: '<path d="M7 14a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 14z"/><path d="M9 17.5v1.5M13 17.5v1.5M17 17.5v1.5"/>',
  rain: '<path d="M7 13.5a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 13.5z"/><path d="M8.5 16.5l-1 3M12.5 16.5l-1 3M16.5 16.5l-1 3"/>',
  storm: '<path d="M7 13a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 13z"/><path d="M12.5 11.5l-2.5 4h3.5l-2 4.5"/>',
  snow: '<path d="M7 13a4.2 4.2 0 01-.4-8.4 5.6 5.6 0 0110.7 1.4A3.5 3.5 0 0117 13z"/><path d="M8.5 16.5v.01M12 18.5v.01M15.5 16.5v.01M10 20.8v.01M14 20.8v.01"/>',
  wind: '<path d="M3 9h11a2.5 2.5 0 10-2.4-3.2M3 14h15a2.5 2.5 0 11-2.4 3.2M3 19h6"/>',
  arrow: '<path d="M12 3l5.5 14L12 14l-5.5 3z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
};

export function glyph(name: string, size = 16, sw = 2): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[name] ?? G.other}</svg>`;
}

export function typeGlyphName(t: DisruptionOrReportType | string | null | undefined): string {
  return t && G[t] ? t : "other";
}

export const TYPE_LABEL: Record<string, string> = {
  landslide: "Landslide",
  flood: "Flood",
  road_damage: "Road damage",
  bridge_damage: "Bridge damage",
  congestion: "Congestion",
  road_blockage: "Road blockage",
  traffic_disruption: "Traffic disruption",
  other: "Other",
};

/* ------------------------------------------------------------------ icons */

export function disruptionIcon(opts: { type: DisruptionOrReportType; severity: Severity; status: DisruptionStatus; selected: boolean }) {
  const { type, severity, status, selected } = opts;
  const pulse = status === "active" && (severity === "critical" || severity === "high");
  const cls = ["pm-pin", `pm-st-${status}`, selected ? "pm-sel" : "", pulse ? "pm-pulse-on" : ""].join(" ");
  return L.divIcon({
    className: "",
    iconSize: [40, 48],
    iconAnchor: [20, 44],
    popupAnchor: [0, -40],
    html: `<div class="${cls}" style="--c:${SEVERITY_COLOR[severity]}"><span class="pm-ring"></span><div class="pm-badge">${glyph(typeGlyphName(type), 17, 2.1)}</div><i class="pm-tail"></i>${status === "resolved" ? '<b class="pm-tick">✓</b>' : ""}</div>`,
  });
}

export function reportIcon(status: FieldReportStatus, severity: Severity) {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div class="pm-report" style="--c:${REPORT_COLOR[status]}">${glyph("camera", 14, 2.2)}<i style="background:${SEVERITY_COLOR[severity]}"></i></div>`,
  });
}

export function alertIcon(severity: AlertSeverity | string) {
  const c = ALERT_COLOR[severity as AlertSeverity] ?? "#64748b";
  return L.divIcon({
    className: "",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div class="pm-alert ${severity === "critical" || severity === "emergency" ? "pm-pulse-on" : ""}" style="--c:${c}"><span class="pm-ring"></span><div><span>${glyph("bell", 14, 2.2)}</span></div></div>`,
  });
}

export function districtIcon(band: AccessibilityBand | null, cutOff: boolean, label: string) {
  const c = cutOff ? "#dc2626" : band ? BAND_COLOR[band] : "#94a3b8";
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div class="pm-district ${cutOff ? "pm-cut" : ""}" style="--c:${c}" title="${label.replace(/"/g, "&quot;")}">${glyph("hq", 14, 2.2)}</div>`,
  });
}

const WX_TINT: Record<"none" | "light" | "moderate" | "heavy", string> = {
  none: "#64748b",
  light: "#0284c7",
  moderate: "#2563eb",
  heavy: "#6d28d9",
};

export function weatherIcon(opts: { kind: WeatherKind; isDay: boolean; tempC: number; rainMm: number; count?: number }) {
  const lvl = rainIntensity(opts.rainMm);
  const g = opts.kind === "clear" && !opts.isDay ? "night" : opts.kind;
  const rain = opts.rainMm >= 0.1 ? `<em>${opts.rainMm < 10 ? opts.rainMm.toFixed(1) : Math.round(opts.rainMm)}<small>mm</small></em>` : "";
  return L.divIcon({
    className: "",
    iconSize: [78, 30],
    iconAnchor: [39, 15],
    html: `<div class="pm-wx ${lvl === "heavy" ? "pm-pulse-on" : ""}" style="--c:${WX_TINT[lvl]}"><span class="pm-ring"></span>${glyph(g, 15, 2)}<b>${Math.round(opts.tempC)}°</b>${rain}${opts.count && opts.count > 1 ? `<span class="pm-wx-n">+${opts.count - 1}</span>` : ""}</div>`,
  });
}

export function clusterIcon(count: number, color: string, label?: string) {
  const s = count >= 100 ? 46 : count >= 10 ? 40 : 34;
  return L.divIcon({
    className: "",
    iconSize: [s, s],
    iconAnchor: [s / 2, s / 2],
    html: `<div class="pm-cluster" style="--c:${color};width:${s}px;height:${s}px"><span>${label ?? count}</span></div>`,
  });
}

export function truckBadge(color: string) {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div class="pm-truck" style="--c:${color}">${glyph("truck", 15, 2.1)}</div>`,
  });
}

export function windArrowHtml(deg: number) {
  return `<span style="display:inline-block;transform:rotate(${Math.round(deg + 180)}deg)">${glyph("arrow", 11, 2)}</span>`;
}