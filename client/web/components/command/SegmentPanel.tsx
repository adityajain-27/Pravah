"use client";

// Click a road on the map → this. Pulls GET /roads/segments/:id (full
// attributes + current state + latest risk scores) and lets an officer
// correct the status directly via PATCH /roads/segments/:id/state.
//
// That PATCH is the *manual override* path, deliberately separate from the
// confidence engine's own applyLadder() — the case it exists for is "PWD
// confirms this road reopened faster than any new field-report evidence
// would have cleared it". Restricted to admin/state_officer/district_officer/
// pwd_engineer; other roles get a 403 and the buttons stay hidden.

import { useEffect, useState } from "react";
import { fetchRoadSegment, updateSegmentState } from "@/lib/api/network";
import { useAuthStore } from "@/store/authStore";
import type { RoadSegmentDetail, SegmentStatus } from "@/lib/types/api";
import {
  num, pct, timeAgo, titleize,
  SEGMENT_STATUS_CHIP, SEGMENT_STATUS_COLOR, SEGMENT_STATUS_LABEL,
} from "@/lib/format";
import { IconX } from "@/components/command/icons";
import { IconRoute } from "@/components/marketing/icons";

const STATE_WRITERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];
const STATUSES: SegmentStatus[] = ["open", "soft_avoid", "heavy_avoid", "impassable"];

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-neutral-100 py-1.5 last:border-0">
      <span className="text-[11px] text-neutral-400">{label}</span>
      <span className="text-[11.5px] font-medium tabular-nums text-neutral-800">{value}</span>
    </div>
  );
}

export function SegmentPanel({ segmentId, onClose }: { segmentId: string; onClose: () => void }) {
  const role = useAuthStore((s) => s.user?.role);
  const canOverride = !!role && STATE_WRITERS.includes(role);

  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  // Tagged with the segment it belongs to: switching segments then derives
  // loading from the tag rather than resetting state synchronously inside the
  // effect (react-hooks/set-state-in-effect).
  const [result, setResult] = useState<{ id: string; segment: RoadSegmentDetail | null; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchRoadSegment(segmentId)
      .then((s) => {
        if (!cancelled) setResult({ id: segmentId, segment: s, error: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setResult({ id: segmentId, segment: null, error: e instanceof Error ? e.message : "Could not load segment." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [segmentId]);

  const current = result && result.id === segmentId ? result : null;
  const segment = current?.segment ?? null;
  const loading = current == null;
  // A failed override shouldn't be wiped by an unrelated re-render, and a
  // failed load shouldn't be overwritten by one — keep them separate.
  const error = writeError ?? current?.error ?? null;

  const override = async (status: SegmentStatus) => {
    setBusy(true);
    setWriteError(null);
    try {
      const updated = await updateSegmentState(segmentId, { status });
      // The PATCH returns the segment_state row, not the whole segment —
      // merge it in rather than refetching the full geometry again.
      setResult((prev) =>
        prev?.segment
          ? {
              ...prev,
              segment: {
                ...prev.segment,
                status: updated.status,
                confidence: updated.confidence,
                state_updated_at: updated.updated_at,
              },
            }
          : prev,
      );
    } catch (e) {
      setWriteError(e instanceof Error ? e.message : "Could not update status.");
    } finally {
      setBusy(false);
    }
  };

  const length = num(segment?.length_m);
  const load = num(segment?.bridge_load_rating_t);
  const height = num(segment?.max_height_m);
  const weight = num(segment?.max_weight_t);
  const speed = num(segment?.practical_speed_kmh);
  const slope = num(segment?.avg_slope);
  const status = segment?.status;

  return (
    <div className="absolute bottom-4 left-4 z-[1050] w-[300px] max-w-[calc(100%-2rem)] overflow-hidden rounded-2xl bg-white shadow-[0_16px_48px_-20px_rgba(15,35,30,0.35)] ring-1 ring-neutral-200">
      <div className="flex items-start justify-between gap-2 border-b border-neutral-100 px-3.5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-wide text-neutral-400">
            <IconRoute className="h-3 w-3" /> Road segment
          </div>
          <h3 className="mt-0.5 truncate text-[13.5px] font-semibold text-neutral-900">
            {segment?.name || `Segment ${segmentId}`}
          </h3>
          {segment?.highway && (
            <p className="text-[10.5px] capitalize text-neutral-400">{titleize(segment.highway)}</p>
          )}
        </div>
        <button onClick={onClose} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Close">
          <IconX className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="scrollbar-thin max-h-[46vh] overflow-y-auto px-3.5 py-3">
        {loading && <div className="h-24 animate-pulse rounded-lg bg-neutral-100" />}
        {error && !loading && <p className="text-[11.5px] text-red-600">{error}</p>}

        {segment && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
                  status ? SEGMENT_STATUS_CHIP[status] : "bg-neutral-100 text-neutral-500 ring-neutral-200"
                }`}
              >
                {status ? SEGMENT_STATUS_LABEL[status] : "No state recorded"}
              </span>
              {segment.confidence != null && (
                <span className="text-[10.5px] text-neutral-400">
                  {pct(segment.confidence)} conf.
                </span>
              )}
            </div>
            {segment.state_updated_at && (
              <p className="mt-1 text-[10.5px] text-neutral-400">
                Updated {timeAgo(segment.state_updated_at)}
              </p>
            )}

            <div className="mt-3">
              {length != null && <Row label="Length" value={`${(length / 1000).toFixed(2)} km`} />}
              {speed != null && <Row label="Practical speed" value={`${speed.toFixed(0)} km/h`} />}
              {load != null && <Row label="Bridge load rating" value={`${load.toFixed(1)} t`} />}
              {weight != null && <Row label="Max weight" value={`${weight.toFixed(1)} t`} />}
              {height != null && <Row label="Max height" value={`${height.toFixed(2)} m`} />}
              {slope != null && <Row label="Avg slope" value={`${slope.toFixed(1)}%`} />}
              {segment.surface && <Row label="Surface" value={titleize(segment.surface)} />}
              {segment.predicted_risk_24h != null && (
                <Row label="Predicted risk (24h)" value={pct(segment.predicted_risk_24h)} />
              )}
            </div>

            {segment.latest_risk?.length > 0 && (
              <div className="mt-3">
                <h4 className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
                  Latest risk scores
                </h4>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {segment.latest_risk.map((r) => (
                    <li key={`${r.risk_type}-${r.horizon_h}`} className="flex items-center justify-between rounded-md bg-neutral-50 px-2 py-1 text-[11px]">
                      <span className="capitalize text-neutral-600">
                        {r.risk_type} · {r.horizon_h}
                      </span>
                      <span className="font-semibold tabular-nums text-neutral-800">{pct(r.probability)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {canOverride && (
              <div className="mt-3.5 border-t border-neutral-100 pt-3">
                <h4 className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
                  Officer override
                </h4>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {STATUSES.map((s) => (
                    <button
                      key={s}
                      disabled={busy || status === s}
                      onClick={() => override(s)}
                      className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2 py-1.5 text-[10.5px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SEGMENT_STATUS_COLOR[s] }} />
                      {SEGMENT_STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
