// SVG string builders shared by Leaflet DivIcons and the legend. Colors use CSS
// variables so they follow the theme without re-creating icons.

export type DisruptionGlyphStatus = "active" | "monitoring" | "resolved";
export type ConfidenceTier = "high" | "medium" | "low" | "unknown";

export function confidenceTier(c: number | null | undefined): ConfidenceTier {
  if (c == null || !Number.isFinite(c)) return "unknown";
  if (c >= 0.7) return "high";
  if (c >= 0.4) return "medium";
  return "low";
}

const RING_DASH: Record<ConfidenceTier, string> = { high: "none", medium: "4 2.5", low: "1.5 3", unknown: "1.5 3" };

/** 28px marker: shape = status (triangle / hollow triangle / check circle), ring stroke = confidence tier. */
export function disruptionGlyphSvg(status: DisruptionGlyphStatus, tier: ConfidenceTier, size = 28): string {
  const dash = RING_DASH[tier];
  const ring = `<circle cx="14" cy="14" r="12.5" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="${dash}"/>`;
  let shape: string;
  if (status === "active") {
    shape = `<path d="M14 7.2L20.6 19H7.4z" fill="var(--ink)" stroke="var(--ink)" stroke-width="1.4" stroke-linejoin="round"/><path d="M14 11.4v3.6" stroke="var(--surface)" stroke-width="1.8" stroke-linecap="round"/><circle cx="14" cy="17.2" r="0.95" fill="var(--surface)"/>`;
  } else if (status === "monitoring") {
    shape = `<path d="M14 7.2L20.6 19H7.4z" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round"/><circle cx="14" cy="15.4" r="1.4" fill="var(--ink)"/>`;
  } else {
    shape = `<circle cx="14" cy="14" r="6.2" fill="none" stroke="var(--ink-3)" stroke-width="1.6"/><path d="M11 14.2l2.2 2.2L17.2 12" fill="none" stroke="var(--ink-3)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true" focusable="false">${ring}${shape}</svg>`;
}

/** Truck marker: ink rounded square with a heading arrow; muted + dashed when stale. */
export function truckGlyphSvg(heading: number | null, stale: boolean, size = 30): string {
  const rot = heading == null ? 0 : Math.round(heading);
  const arrow =
    heading == null
      ? `<circle cx="15" cy="15" r="4" fill="var(--paper)"/>`
      : `<g transform="rotate(${rot} 15 15)"><path d="M15 6.5L21 20l-6-3.2L9 20z" fill="var(--paper)"/></g>`;
  const fill = stale ? "var(--ink-3)" : "var(--ink)";
  const dash = stale ? ` stroke-dasharray="3 2.5"` : "";
  return `<svg width="${size}" height="${size}" viewBox="0 0 30 30" aria-hidden="true" focusable="false"><rect x="2.5" y="2.5" width="25" height="25" rx="7" fill="${fill}" stroke="var(--surface)" stroke-width="2"${dash}/>${arrow}</svg>`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
