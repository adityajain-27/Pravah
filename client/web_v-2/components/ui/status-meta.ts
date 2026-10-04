export const SEGMENT_STATUSES = ["open", "soft_avoid", "heavy_avoid", "impassable"] as const;
export type SegmentStatus = (typeof SEGMENT_STATUSES)[number];

export type SegmentWeave = "plain" | "twill" | "diamond" | "cross";

export interface SegmentStatusMeta {
  /** CSS custom property holding the solid stroke color (resolve with getComputedStyle for Leaflet). */
  cssVar: string;
  /** Tint bg + readable fg utility class from globals.css. */
  className: string;
  /** Weave hatch pattern (.weave-<name>). */
  weave: SegmentWeave;
  /** Leaflet dashArray; undefined = solid. */
  dash: string | undefined;
  /** Draw cross-ticks along the line (impassable). */
  ticks: boolean;
  /** Leaflet stroke weight. */
  weight: number;
  /** Glyph id, matches StatusGlyph shape. */
  glyph: "circle-check" | "triangle-dot" | "diamond-bar" | "octagon-x";
  /** Severity order, 0 = best. */
  order: number;
}

export const SEGMENT_STATUS_META: Record<SegmentStatus, SegmentStatusMeta> = {
  open: { cssVar: "--sev-open", className: "sev-open", weave: "plain", dash: undefined, ticks: false, weight: 3, glyph: "circle-check", order: 0 },
  soft_avoid: { cssVar: "--sev-soft", className: "sev-soft", weave: "twill", dash: "8 6", ticks: false, weight: 4, glyph: "triangle-dot", order: 1 },
  heavy_avoid: { cssVar: "--sev-heavy", className: "sev-heavy", weave: "diamond", dash: "14 4 2 4", ticks: false, weight: 5, glyph: "diamond-bar", order: 2 },
  impassable: { cssVar: "--sev-block", className: "sev-block", weave: "cross", dash: undefined, ticks: true, weight: 6, glyph: "octagon-x", order: 3 },
};
