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
import { num, pct, SEGMENT_STATUS_COLOR, SEGMENT_STATUS_LABEL } from "@/lib/format";
import { IconRoute } from "@/components/marketing/icons";
import { Chip, Empty, SurfaceHead } from "@/components/ui/ix";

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
    <section className="ix-surface flex h-full flex-col overflow-hidden">
      <SurfaceHead title="Bottleneck corridors" hint="Roads with the most disrupted segments" />

      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {shown.length === 0 ? (
          <Empty title="No disrupted corridors" hint="All monitored roads are passable." icon={<IconRoute className="h-5 w-5" />} />
        ) : (
          <ul className="ix-list">
            {shown.map((b) => {
              const worst = RANK_STATUS[b.worst_severity_rank];
              const conf = num(b.avg_confidence);
              const color = SEGMENT_STATUS_COLOR[worst ?? b.most_common_status];
              return (
                <li key={`${b.name}-${b.zone_id ?? "x"}`} className="ix-row flex-col !items-stretch !gap-2.5" style={{ ["--rail" as string]: color }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="ix-row-title truncate !text-[13px]">{b.name}</div>
                      <div className="ix-row-meta">
                        <span>{b.disrupted_segment_count} segment{b.disrupted_segment_count === 1 ? "" : "s"} disrupted</span>
                        {conf != null && <span>{pct(conf)} confidence</span>}
                      </div>
                    </div>
                    <Chip color={SEGMENT_STATUS_COLOR[b.most_common_status]}>{SEGMENT_STATUS_LABEL[b.most_common_status]}</Chip>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[color:var(--ix-inset)]">
                    <div className="h-full rounded-full" style={{ width: `${Math.round((b.disrupted_segment_count / maxCount) * 100)}%`, background: color }} />
                  </div>
                  {/* Only worth saying when the worst segment is harsher than the corridor's typical condition. */}
                  {worst && worst !== b.most_common_status && b.worst_severity_rank > 1 && (
                    <p className="text-[11.5px] font-semibold text-red-600">Worst segment: {SEGMENT_STATUS_LABEL[worst]}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {compact && bottlenecks.length > shown.length && (
        <div className="border-t border-[color:var(--ix-line)] px-4 py-2 text-[11.5px] text-[color:var(--ix-ink-3)]">+{bottlenecks.length - shown.length} more on Situation</div>
      )}
    </section>
  );
}