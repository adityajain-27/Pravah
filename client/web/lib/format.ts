// Shared display helpers. The `num()` one matters more than it looks:
// Prisma serialises every Decimal column (stock_days_remaining,
// bridge_load_rating_t, evidence weight, ...) as a STRING, so arithmetic and
// toFixed() on a raw API value silently misbehave — CLAUDE.md calls this out
// as a known gotcha on this stack.

import type { SegmentStatus, Severity } from "@/lib/types/api";

/** Decimal-safe: turns Prisma's string Decimals into real numbers, null-safe. */
export function num(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Takes the raw API value, string Decimal or number — confidence columns come
 * back as strings, so requiring the caller to num() first just moves the
 * gotcha one line up.
 */
export function pct(v: string | number | null | undefined, digits = 0): string {
  const n = num(v);
  if (n == null) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

export function titleize(s: string | null | undefined): string {
  if (!s) return "—";
  return s.replace(/_/g, " ");
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const SEVERITY_CHIP: Record<Severity, string> = {
  unknown: "bg-neutral-100 text-neutral-500 ring-neutral-200",
  low: "bg-sky-50 text-sky-600 ring-sky-100",
  medium: "bg-amber-50 text-amber-600 ring-amber-100",
  high: "bg-orange-50 text-orange-600 ring-orange-100",
  critical: "bg-red-50 text-red-600 ring-red-100",
};

/** Segment status → map/graph colour. Matches the ladder's worst-first sense. */
export const SEGMENT_STATUS_COLOR: Record<SegmentStatus, string> = {
  open: "#10b981",
  soft_avoid: "#f59e0b",
  heavy_avoid: "#ea580c",
  impassable: "#dc2626",
};

export const SEGMENT_STATUS_CHIP: Record<SegmentStatus, string> = {
  open: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  soft_avoid: "bg-amber-50 text-amber-700 ring-amber-100",
  heavy_avoid: "bg-orange-50 text-orange-700 ring-orange-100",
  impassable: "bg-red-50 text-red-700 ring-red-100",
};

export const SEGMENT_STATUS_LABEL: Record<SegmentStatus, string> = {
  open: "Open",
  soft_avoid: "Avoid if possible",
  heavy_avoid: "Strongly avoid",
  impassable: "Impassable",
};

/** Risk probability → the same 4-stop scale the status colours use. */
export function riskColor(p: number | null | undefined): string {
  if (p == null) return "#9ca3af";
  if (p >= 0.7) return "#dc2626";
  if (p >= 0.45) return "#ea580c";
  if (p >= 0.2) return "#f59e0b";
  return "#10b981";
}
