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
import { IconPackage } from "@/components/marketing/icons";
import { Chip, Empty, SurfaceHead } from "@/components/ui/ix";

const SEVERITY_COLOR: Record<SupplyGap["severity"], string> = {
  watch: "#0284c7",
  shortage: "#d97706",
  critical: "#d92d20",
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
  const cut = gaps.filter((g) => g.is_cut_off).length;

  return (
    <section className="ix-surface flex h-full flex-col overflow-hidden">
      <SurfaceHead
        title="Supply gaps"
        hint="Days of stock left, worst first"
        right={cut > 0 ? <Chip tone="red">{cut} cut off</Chip> : undefined}
      />

      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {shown.length === 0 ? (
          <Empty title="No supply gaps" hint="Every tracked zone has stock." icon={<IconPackage className="h-5 w-5" />} />
        ) : (
          <ul className="ix-list">
            {shown.map((g) => (
              <li key={g.gap_id} className="ix-row" style={{ ["--rail" as string]: g.is_cut_off ? "#d92d20" : SEVERITY_COLOR[g.severity] }}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="ix-row-title truncate !text-[13px]">
                      {g.zone?.name ?? (g.zone_id != null ? `Zone ${g.zone_id}` : "Unzoned")}
                    </span>
                    <Chip color={SEVERITY_COLOR[g.severity]}>{g.severity}</Chip>
                  </div>
                  <div className="ix-row-meta">
                    <span>{titleize(g.commodity_type)}</span>
                    {g.priority && <span>{titleize(g.priority)} priority</span>}
                    {g.is_cut_off && <span className="font-semibold text-red-600">No route in</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className={`text-[18px] font-bold leading-none tabular-nums ${daysTone(g.stock_days_remaining)}`}>{daysLabel(g.stock_days_remaining)}</div>
                  <div className="mt-1 text-[10.5px] text-[color:var(--ix-ink-4)]">of stock</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {compact && gaps.length > shown.length && (
        <div className="border-t border-[color:var(--ix-line)] px-4 py-2 text-[11.5px] text-[color:var(--ix-ink-3)]">+{gaps.length - shown.length} more on Situation</div>
      )}
    </section>
  );
}