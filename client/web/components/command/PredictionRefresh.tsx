"use client";

// POST /predictions/refresh — the admin-only manual trigger for the batch ML
// scoring job (docs/SERVER_PLAN.md §8.9 calls it "the demo button").
//
// This is not a cheap read: refreshScores() pulls every refreshable segment
// id, sends the whole batch to the ML service, and writes the returned scores
// in one transaction. It's admin-only for exactly that reason, so the button
// only renders for admins and says what it costs rather than looking like a
// page refresh.

import { useState } from "react";
import { refreshPredictions } from "@/lib/api/network";
import { useAuthStore } from "@/store/authStore";
import type { RiskHorizon } from "@/lib/types/api";
import { IconSparkles } from "@/components/command/icons";

// RISK_HORIZONS in prediction.validation.js — only these two. Anything else
// is rejected by z.enum at the route.
const HORIZONS: RiskHorizon[] = ["24h", "72h"];

export function PredictionRefresh() {
  const role = useAuthStore((s) => s.user?.role);
  const [horizon, setHorizon] = useState<RiskHorizon>("24h");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // requireRole("admin") — anyone else gets a 403, so there's no point
  // showing them a button.
  if (role !== "admin") return null;

  const run = async () => {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const r = await refreshPredictions(horizon);
      // scored: 0 is a real, meaningful outcome — the ML service answered
      // with nothing, or there were no refreshable segments. Saying "done"
      // there would hide a broken pipeline.
      setResult(
        r.scored > 0
          ? `Scored ${r.scored} segments at ${r.horizon}.`
          : `No scores written — the ML service returned nothing for ${r.horizon}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-panel-light flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-600">
        <IconSparkles className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold text-neutral-900">Re-score risk predictions</div>
        <div className="text-[11px] text-neutral-400">
          Sends every refreshable segment to the ML service and rewrites its risk scores. Admin only.
        </div>
      </div>

      <select
        value={horizon}
        onChange={(e) => setHorizon(e.target.value as RiskHorizon)}
        disabled={busy}
        className="rounded-full bg-white px-3 py-1.5 text-[12px] text-neutral-700 ring-1 ring-neutral-200 focus:outline-none disabled:opacity-50"
        aria-label="Prediction horizon"
      >
        {HORIZONS.map((h) => (
          <option key={h} value={h}>{h} horizon</option>
        ))}
      </select>

      <button
        onClick={run}
        disabled={busy}
        className="rounded-full bg-neutral-900 px-4 py-2 text-[12px] font-semibold text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {busy ? "Scoring…" : "Run now"}
      </button>

      {(result || error) && (
        <p className={`w-full text-[11.5px] ${error ? "text-red-600" : "text-neutral-500"}`}>
          {error ?? result}
        </p>
      )}
    </div>
  );
}
