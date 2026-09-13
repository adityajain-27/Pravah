"use client";

// GET /situational-awareness/bottlenecks. The SQL groups by road NAME, so
// "NH-6" with six bad segments is ONE row saying "6 segments disrupted" —
// not six rows. That grouping is the whole point: an officer cares about
// "which corridor is broken", not about individual OSM way IDs.
//
// worst_severity_rank is a CASE in the query (1 open → 4 impassable), which
// is what the server sorts on. We show most_common_status as the chip because
// that's the corridor's typical condition, and call out the worst separately
// when it's harsher than the typical — one impassable segment in an otherwise
// soft_avoid corridor still cuts the route.

import type { Bottleneck, SegmentStatus } from "@/lib/types/api";
import { num, pct, SEGMENT_STATUS_CHIP, SEGMENT_STATUS_COLOR, SEGMENT_STATUS_LABEL } from "@/lib/format";
import { IconRoute } from "@/components/marketing/icons";

const RANK_STATUS: Record<number, SegmentStatus> = {
  1: "open",
  2: "soft_avoid",
  3: "heavy_avoid",
  4: "impassable",
};

export function BottleneckPanel({ bottlenecks, compact = false }: { bottlenecks: Bottleneck[]; compact?: boolean }) {
  const shown = compact ? bottlenecks.slice(0, 6) : bottlenecks;
  const maxCount = Math.max(1, ...bottlenecks.map((b) => b.disrupted_segment_count));

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
          <IconRoute className="h-3.5 w-3.5 text-orange-600" />
          Bottleneck corridors
        </h2>
        <span className="text-[10.5px] text-neutral-400">by disrupted segments</span>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-2.5">
        {shown.length === 0 && (
          <p className="px-3 py-6 text-center text-[12px] text-neutral-400">
            No disrupted corridors right now.
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {shown.map((b) => {
            const worst = RANK_STATUS[b.worst_severity_rank];
            const conf = num(b.avg_confidence);
            return (
              <li key={`${b.name}-${b.zone_id ?? "x"}`} className="rounded-xl border border-neutral-100 bg-white px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-semibold text-neutral-900">{b.name}</div>
                    <div className="mt-0.5 text-[11px] text-neutral-500">
                      {b.disrupted_segment_count} segment{b.disrupted_segment_count === 1 ? "" : "s"} disrupted
                      {conf != null && <span className="text-neutral-400"> · {pct(conf)} avg confidence</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEGMENT_STATUS_CHIP[b.most_common_status]}`}>
                    {SEGMENT_STATUS_LABEL[b.most_common_status]}
                  </span>
                </div>

                {/* Relative bar: how bad this corridor is against the worst one on screen. */}
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.round((b.disrupted_segment_count / maxCount) * 100)}%`,
                      background: SEGMENT_STATUS_COLOR[worst ?? b.most_common_status],
                    }}
                  />
                </div>

                {/* Only worth saying when the worst segment is harsher than the
                    corridor's typical condition — otherwise it's noise. */}
                {worst && worst !== b.most_common_status && b.worst_severity_rank > 1 && (
                  <p className="mt-1.5 text-[10.5px] font-medium text-red-600">
                    Worst segment: {SEGMENT_STATUS_LABEL[worst]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {compact && bottlenecks.length > shown.length && (
        <div className="border-t border-neutral-100 px-4 py-2 text-[11px] text-neutral-400">
          +{bottlenecks.length - shown.length} more
        </div>
      )}
    </div>
  );
}
