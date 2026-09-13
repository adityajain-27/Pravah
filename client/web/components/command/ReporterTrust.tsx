"use client";

// GET /users/:id/reliability — the Beta-prior trust score the confidence
// engine actually weights a field_report by. Showing it next to a pending
// report is the difference between "someone said so" and "someone with a
// 91% track record over 34 reports said so", which is the judgement an
// officer is being asked to make.
//
// Scores are cached in a module-level Map: the verification queue renders
// dozens of reports and the same reporter files many of them, so without a
// cache one officer's page load fires the same request twenty times.
// districtScope means an out-of-district reporter returns 404 (not 403) —
// treated as "unavailable", not as an error worth showing in red.

import { useEffect, useState } from "react";
import { fetchUserReliability } from "@/lib/api/ops";
import type { UserReliability } from "@/lib/types/api";
import { pct } from "@/lib/format";
import { IconShieldCheck } from "@/components/marketing/icons";

const cache = new Map<string, Promise<UserReliability>>();

function getReliability(userId: string): Promise<UserReliability> {
  let p = cache.get(userId);
  if (!p) {
    p = fetchUserReliability(userId);
    // A failure shouldn't be cached forever — a 404 from districtScope is
    // permanent for this officer, but a network blip isn't.
    p.catch(() => cache.delete(userId));
    cache.set(userId, p);
  }
  return p;
}

/**
 * A new reporter sits at the role prior (alpha=1,beta=1 → 50%) with zero
 * history, which looks identical to a reporter who's been right half the
 * time. The report count is what distinguishes them, so it's never hidden.
 */
function tone(r: number, total: number): string {
  if (total === 0) return "bg-neutral-50 text-neutral-500 ring-neutral-200";
  if (r >= 0.75) return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  if (r >= 0.5) return "bg-amber-50 text-amber-700 ring-amber-100";
  return "bg-red-50 text-red-700 ring-red-100";
}

export function ReporterTrust({ reporterId }: { reporterId: string | null }) {
  // One state object carrying the id it belongs to, written only from the
  // fetch callbacks. That's what lets "loading" and "stale" be DERIVED below
  // instead of reset synchronously in the effect — which would cascade a
  // render on every reporter change (react-hooks/set-state-in-effect).
  const [state, setState] = useState<{ id: string; data: UserReliability | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!reporterId) return;
    let cancelled = false;
    getReliability(reporterId)
      .then((d) => {
        if (!cancelled) setState({ id: reporterId, data: d, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ id: reporterId, data: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [reporterId]);

  // Anything held for a different reporter is stale — treat it as not loaded.
  const current = state && state.id === reporterId ? state : null;
  const data = current?.data ?? null;
  const failed = current?.failed ?? false;

  if (!reporterId) {
    return (
      <span className="text-[11px] text-neutral-300" title="Anonymous or system-generated report">
        no reporter
      </span>
    );
  }

  // Out of district (404 via districtScope) or unreadable — say so plainly
  // rather than implying a score of zero.
  if (failed) {
    return (
      <span className="text-[11px] text-neutral-300" title="Reporter is outside your district scope">
        trust n/a
      </span>
    );
  }

  if (!data) {
    return <span className="inline-block h-5 w-24 animate-pulse rounded-full bg-neutral-100" />;
  }

  const total = data.reports_confirmed + data.reports_rejected;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${tone(data.reliability, total)}`}
      title={
        total === 0
          ? "No verified history yet — this score is the role prior, not a track record."
          : `${data.reports_confirmed} confirmed / ${data.reports_rejected} rejected. This is the weight the confidence engine gives their reports.`
      }
    >
      <IconShieldCheck className="h-3 w-3" />
      {pct(data.reliability)} trust
      <span className="font-medium text-neutral-400">
        {total === 0 ? "· new" : `· ${total} report${total === 1 ? "" : "s"}`}
      </span>
    </span>
  );
}
