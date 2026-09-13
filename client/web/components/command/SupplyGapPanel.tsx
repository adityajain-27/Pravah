"use client";

// GET /situational-awareness/supply-gaps, which had no UI at all. This is the
// "Diphu has 2 days of insulin and NH-6 is cut" story schema.prisma names
// directly on the SupplyGap model — the single most quotable output of the
// whole platform, and it was invisible.
//
// Ordering is the server's: severity desc, then stock_days_remaining asc.
// Cut-off zones are called out separately because is_cut_off is what turns a
// shortage into an emergency — you can truck supplies into a zone that's
// merely low, not into one with no route in.

import type { SupplyGap } from "@/lib/types/api";
import { num, titleize } from "@/lib/format";
import { IconPackage, IconTriangleAlert } from "@/components/marketing/icons";

const SEVERITY_CHIP: Record<SupplyGap["severity"], string> = {
  watch: "bg-sky-50 text-sky-700 ring-sky-100",
  shortage: "bg-amber-50 text-amber-700 ring-amber-100",
  critical: "bg-red-50 text-red-700 ring-red-100",
};

function daysLabel(v: string | number | null | undefined): string {
  const d = num(v);
  if (d == null) return "—";
  if (d < 1) return "<1 day";
  return `${d.toFixed(d < 10 ? 1 : 0)} days`;
}

/** Under three days of stock is the point where dispatch has to act now. */
function daysTone(v: string | number | null | undefined): string {
  const d = num(v);
  if (d == null) return "text-neutral-400";
  if (d <= 1) return "text-red-600";
  if (d <= 3) return "text-orange-600";
  if (d <= 7) return "text-amber-600";
  return "text-neutral-600";
}

export function SupplyGapPanel({ gaps, compact = false }: { gaps: SupplyGap[]; compact?: boolean }) {
  const shown = compact ? gaps.slice(0, 6) : gaps;

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
          <IconPackage className="h-3.5 w-3.5 text-teal-600" />
          Supply gaps
        </h2>
        {gaps.some((g) => g.is_cut_off) && (
          <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-inset ring-red-100">
            <IconTriangleAlert className="h-2.5 w-2.5" />
            {gaps.filter((g) => g.is_cut_off).length} cut off
          </span>
        )}
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-2.5">
        {shown.length === 0 && (
          <p className="px-3 py-6 text-center text-[12px] text-neutral-400">
            No supply gaps recorded.
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {shown.map((g) => (
            <li
              key={g.gap_id}
              className={`rounded-xl border px-3 py-2.5 ${
                g.is_cut_off ? "border-red-200 bg-red-50/50" : "border-neutral-100 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-neutral-900">
                    {g.zone?.name ?? (g.zone_id != null ? `Zone ${g.zone_id}` : "Unzoned")}
                  </div>
                  <div className="mt-0.5 text-[11px] capitalize text-neutral-500">
                    {titleize(g.commodity_type)}
                    {g.priority && <span className="text-neutral-400"> · {titleize(g.priority)}</span>}
                  </div>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_CHIP[g.severity]}`}>
                  {g.severity}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <span className={`text-[13px] font-bold tabular-nums ${daysTone(g.stock_days_remaining)}`}>
                  {daysLabel(g.stock_days_remaining)}
                  <span className="ml-1 text-[10px] font-medium text-neutral-400">of stock</span>
                </span>
                {g.is_cut_off && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-red-600">
                    No route in
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {compact && gaps.length > shown.length && (
        <div className="border-t border-neutral-100 px-4 py-2 text-[11px] text-neutral-400">
          +{gaps.length - shown.length} more
        </div>
      )}
    </div>
  );
}
