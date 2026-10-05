// Leaflet draws to canvas/SVG attributes, which cannot read CSS variables, so
// colors are resolved from the live theme tokens. Call again after a theme
// change (see useMapTheme). Server-safe: falls back to the light palette.
import { SEGMENT_STATUS_META, type SegmentStatus } from "@/components/ui/status-meta";

const FALLBACK: Record<string, string> = {
  "--sev-open": "#0e8a5f",
  "--sev-soft": "#d9a400",
  "--sev-heavy": "#e0531f",
  "--sev-block": "#b0124a",
  "--heat-0": "#e3e7f3",
  "--heat-1": "#b5bfdf",
  "--heat-2": "#7f8fc6",
  "--heat-3": "#4a5ca3",
  "--heat-4": "#17264a",
  "--paper": "#f3f4f1",
  "--ink": "#17264a",
  "--ink-3": "#5b6683",
  "--info": "#2f5fd0",
};

export function resolveCssVar(name: string): string {
  if (typeof document === "undefined") return FALLBACK[name] ?? "#808080";
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || FALLBACK[name] || "#808080";
}

export function resolveStatusColor(status: SegmentStatus): string {
  return resolveCssVar(SEGMENT_STATUS_META[status].cssVar);
}

export function resolveHeatRamp(): string[] {
  return [0, 1, 2, 3, 4].map((i) => resolveCssVar(`--heat-${i}`));
}

/** 0..1 probability to a ramp index 0..4. */
export function heatIndex(p: number): number {
  const v = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
  return Math.min(4, Math.floor(v * 5));
}
