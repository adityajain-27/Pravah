"use client";

// The bar chart schema.prisma's confidence_breakdown column comment calls
// "THE DEMO". Every factor here is a real key written by
// incidents.confidence.js#computeConfidence — nothing is derived or invented.
//
// Three of the factors are 0–1 multipliers and render as bars. Two are counts,
// not ratios (independent_reports, contradicting), so they render as figures —
// drawing "3 independent reports" as a 300%-wide bar would be nonsense.
// corroboration is also NOT 0–1: it's 1 + k·ln(1 + n−1), so it starts at 1.0
// and grows above it, which is why it gets its own scale.

import type { ConfidenceBreakdown as Breakdown } from "@/lib/types/api";
import { pct } from "@/lib/format";

const FACTORS: { key: keyof Breakdown; label: string; hint: string }[] = [
  { key: "authority", label: "Source authority", hint: "Highest-authority supporting source (role prior, or a fixed weight for weather/ML/news)" },
  { key: "reliability", label: "Reporter reliability", hint: "Beta-prior track record, shrunk toward the role prior when there are few reports" },
  { key: "recency", label: "Recency", hint: "Exponential decay on evidence age, with a per-type half-life" },
];

function Bar({ label, value, hint }: { label: string; value: number; hint: string }) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div title={hint}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11.5px] text-neutral-500">{label}</span>
        <span className="text-[11.5px] font-semibold tabular-nums text-neutral-800">{pct(value)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
        <div
          className="h-full rounded-full bg-teal-500 transition-[width] duration-500"
          style={{ width: `${clamped * 100}%` }}
        />
      </div>
    </div>
  );
}

export function ConfidenceBreakdown({ breakdown }: { breakdown: Breakdown | null | undefined }) {
  if (!breakdown || Object.keys(breakdown).length === 0) {
    return (
      <p className="rounded-lg bg-neutral-50 px-3 py-2.5 text-[11.5px] text-neutral-400">
        No breakdown recorded yet — the engine writes this the first time
        evidence is scored for this disruption.
      </p>
    );
  }

  const present = FACTORS.filter((f) => typeof breakdown[f.key] === "number");
  const corroboration = breakdown.corroboration;
  const independent = breakdown.independent_reports;
  const contradicting = breakdown.contradicting;

  return (
    <div className="flex flex-col gap-2.5">
      {present.map((f) => (
        <Bar key={f.key} label={f.label} value={breakdown[f.key] as number} hint={f.hint} />
      ))}

      {(corroboration != null || independent != null || contradicting != null) && (
        <div className="mt-0.5 grid grid-cols-3 gap-2 border-t border-neutral-100 pt-2.5">
          {corroboration != null && (
            <div title="Multiplier from independent corroboration: 1 + k·ln(1 + n−1). Starts at 1.0×, so it is not a percentage.">
              <div className="text-[10px] uppercase tracking-wide text-neutral-400">Corrob.</div>
              <div className="text-[13px] font-semibold tabular-nums text-neutral-900">
                {corroboration.toFixed(2)}×
              </div>
            </div>
          )}
          {independent != null && (
            <div title="Distinct reporters — five people in one convoy count as one, not five.">
              <div className="text-[10px] uppercase tracking-wide text-neutral-400">Independent</div>
              <div className="text-[13px] font-semibold tabular-nums text-neutral-900">{independent}</div>
            </div>
          )}
          {contradicting != null && (
            <div title="Evidence arguing the disruption is NOT there. A lower-authority contradiction can't fully flip a higher-authority disruption.">
              <div className="text-[10px] uppercase tracking-wide text-neutral-400">Against</div>
              <div className={`text-[13px] font-semibold tabular-nums ${contradicting > 0 ? "text-amber-600" : "text-neutral-900"}`}>
                {contradicting}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
