"use client";

// The audit trail behind a confidence number: every piece of evidence the
// engine weighed, supporting or contradicting, with the weight it was given.
// This is what makes the score defensible to an officer rather than a
// black-box number — GET /disruptions/:id has always returned it and nothing
// in this app was reading it.

import type { DisruptionEvidence, EvidenceSourceType } from "@/lib/types/api";
import { num, timeAgo, titleize } from "@/lib/format";
import { IconX } from "@/components/command/icons";
import { IconCheck } from "@/components/marketing/icons";

// Fixed authorities from shared/constants/index.js, shown as context for why
// a source counted as much as it did. field_report is deliberately absent
// there — its authority comes from the reporter's role and track record.
const SOURCE_LABEL: Record<EvidenceSourceType, string> = {
  field_report: "Field report",
  weather: "Weather",
  fleet_telemetry: "Fleet telemetry",
  ml_prediction: "ML prediction",
  news: "News",
};

export function EvidenceLedger({ evidence }: { evidence: DisruptionEvidence[] | undefined }) {
  if (!evidence || evidence.length === 0) {
    return (
      <p className="rounded-lg bg-neutral-50 px-3 py-2.5 text-[11.5px] text-neutral-400">
        No evidence rows yet.
      </p>
    );
  }

  // Heaviest first — the row that drove the score should be the row you read
  // first. Support wins ties so the ledger doesn't open on a contradiction.
  const sorted = [...evidence].sort((a, b) => {
    const wa = num(a.weight) ?? 0;
    const wb = num(b.weight) ?? 0;
    if (wb !== wa) return wb - wa;
    return Number(b.supports) - Number(a.supports);
  });

  return (
    <ul className="flex flex-col gap-1.5">
      {sorted.map((e) => {
        const weight = num(e.weight);
        return (
          <li
            key={e.evidence_id}
            className={`rounded-lg border px-2.5 py-2 ${
              e.supports ? "border-emerald-100 bg-emerald-50/40" : "border-amber-200 bg-amber-50/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                    e.supports ? "bg-emerald-500" : "bg-amber-500"
                  } text-white`}
                  title={e.supports ? "Supports the disruption" : "Contradicts the disruption"}
                >
                  {e.supports ? <IconCheck className="h-2.5 w-2.5" /> : <IconX className="h-2.5 w-2.5" />}
                </span>
                <span className="truncate text-[12px] font-medium text-neutral-800">
                  {SOURCE_LABEL[e.source_type] ?? titleize(e.source_type)}
                </span>
              </span>
              {weight != null && (
                <span
                  className="shrink-0 text-[11px] font-semibold tabular-nums text-neutral-500"
                  title="authority × reliability × recency, at the time this was scored"
                >
                  w {weight.toFixed(3)}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 pl-[22px] text-[10.5px] text-neutral-400">
              <span>{e.reporter_id ? `Reporter ${e.reporter_id.slice(0, 8)}` : "Automated source"}</span>
              <span title={e.captured_at ? new Date(e.captured_at).toLocaleString() : undefined}>
                {timeAgo(e.captured_at)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
