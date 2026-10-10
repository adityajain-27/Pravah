"use client";

// GET /bridges — a table, deliberately not a map layer. That route goes
// through the typed Prisma client, and road_segments.geom is Unsupported()
// in schema.prisma, so these rows come back with NO geometry; plotting them
// would mean an extra GET /roads/segments/:id per bridge.
//
// The load rating is the operational number here: routing checks a vehicle's
// gvw_tonnes against bridge_load_rating_t, so an out-of-date rating is what
// sends an overweight truck over an unsafe bridge. PWD engineers own that
// column, which is why the inline edit exists.

import { useEffect, useState } from "react";
import { fetchBridges, updateBridgeRating } from "@/lib/api/network";
import { useAuthStore } from "@/store/authStore";
import type { Bridge } from "@/lib/types/api";
import { num, pct, SEGMENT_STATUS_CHIP, SEGMENT_STATUS_LABEL, titleize } from "@/lib/format";
import { IconMountain } from "@/components/marketing/icons";

// Mirrors RATING_WRITERS in bridge.routes.js.
const RATING_WRITERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];

// Tonnage bands that matter for dispatch: a loaded 6-wheeler is ~16t, a
// 10-wheeler ~25t, an articulated truck 40t+. Anything under 20t can't take
// the standard relief load.
function loadTone(t: number | null): string {
  if (t == null) return "text-neutral-400";
  if (t < 15) return "text-red-600";
  if (t < 25) return "text-amber-600";
  return "text-emerald-600";
}

function RatingEditor({ bridge, onSaved }: { bridge: Bridge; onSaved: (b: Bridge) => void }) {
  const [value, setValue] = useState(String(num(bridge.bridge_load_rating_t) ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const t = Number(value);
    // The server validates positive().max(9999.99); catching it here avoids a
    // round-trip for an obvious typo.
    if (!Number.isFinite(t) || t <= 0 || t > 9999.99) {
      setError("Enter a tonnage between 0 and 9999.99.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await updateBridgeRating(bridge.segment_id, { bridge_load_rating_t: t }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="decimal"
          className="w-16 rounded-md border border-neutral-200 px-1.5 py-1 text-right text-[11px] tabular-nums text-neutral-800 focus:border-teal-500 focus:outline-none"
          aria-label="Load rating in tonnes"
        />
        <span className="text-[10px] text-neutral-400">t</span>
        <button
          onClick={save}
          disabled={busy}
          className="rounded-md bg-neutral-900 px-2 py-1 text-[10px] font-medium text-white hover:bg-neutral-700 disabled:opacity-40"
        >
          {busy ? "…" : "Save"}
        </button>
      </div>
      {error && <span className="max-w-[150px] text-right text-[10px] text-red-600">{error}</span>}
    </div>
  );
}

export function BridgePanel() {
  const role = useAuthStore((s) => s.user?.role);
  const canEdit = !!role && RATING_WRITERS.includes(role);

  const [weakOnly, setWeakOnly] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // Tagged with the filter it was fetched for, so `loading` is derived from a
  // tag mismatch rather than set synchronously in the effect
  // (react-hooks/set-state-in-effect).
  const [result, setResult] = useState<{ weakOnly: boolean; rows: Bridge[]; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    // weakOnly pushes the filter server-side (max_load_rating_t) instead of
    // filtering a 100-row page client-side — otherwise "weak bridges" would
    // only ever mean "weak bridges within the first 100 by segment_id".
    fetchBridges(weakOnly ? { maxLoadRatingT: 20 } : {})
      .then((rows) => {
        if (cancelled) return;
        // Server orders by segment_id; the useful order is weakest first.
        const sorted = [...rows].sort(
          (a, b) => (num(a.bridge_load_rating_t) ?? Infinity) - (num(b.bridge_load_rating_t) ?? Infinity),
        );
        setResult({ weakOnly, rows: sorted, error: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setResult({ weakOnly, rows: [], error: e instanceof Error ? e.message : "Could not load bridges." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [weakOnly]);

  const current = result && result.weakOnly === weakOnly ? result : null;
  const bridges = current?.rows ?? [];
  const error = current?.error ?? null;
  const loading = current == null;

  const patchRow = (updated: Bridge) => {
    setResult((prev) =>
      prev
        ? { ...prev, rows: prev.rows.map((b) => (b.segment_id === updated.segment_id ? updated : b)) }
        : prev,
    );
    setEditing(null);
  };

  return (
    <div className="glass-panel-light flex w-full flex-col overflow-hidden rounded-2xl shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
          <IconMountain className="h-3.5 w-3.5 text-neutral-500" />
          Bridges &amp; load limits
        </h2>
        <button
          onClick={() => setWeakOnly((v) => !v)}
          className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
            weakOnly ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-100" : "text-neutral-400 hover:text-neutral-700"
          }`}
        >
          Under 20t only
        </button>
      </div>

      <div className="scrollbar-thin max-h-[460px] overflow-y-auto">
        {loading && (
          <div className="flex flex-col gap-1.5 p-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-neutral-100" />
            ))}
          </div>
        )}
        {error && !loading && <p className="px-4 py-6 text-center text-[12px] text-red-600">{error}</p>}
        {!loading && !error && bridges.length === 0 && (
          <p className="px-4 py-8 text-center text-[12px] text-neutral-400">
            {weakOnly ? "No bridges rated under 20t." : "No rated bridges in the network yet."}
          </p>
        )}

        {!loading && bridges.length > 0 && (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-white/95 backdrop-blur">
              <tr className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
                <th className="px-4 py-2 font-semibold">Bridge</th>
                <th className="px-2 py-2 text-right font-semibold">Load</th>
                <th className="px-2 py-2 text-right font-semibold">Height</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                {canEdit && <th className="px-4 py-2 font-semibold" />}
              </tr>
            </thead>
            <tbody>
              {bridges.map((b) => {
                const load = num(b.bridge_load_rating_t);
                const height = num(b.max_height_m);
                const st = b.segment_state;
                return (
                  <tr key={b.segment_id} className="border-t border-neutral-100 align-middle hover:bg-neutral-50/60">
                    <td className="max-w-[220px] px-4 py-2">
                      <div className="truncate text-[12px] font-medium text-neutral-900">
                        {b.name || `Segment ${b.segment_id}`}
                      </div>
                      <div className="text-[10.5px] text-neutral-400">
                        {b.highway ? titleize(b.highway) : "—"}
                        {b.zone_id != null && <span> · zone {b.zone_id}</span>}
                      </div>
                    </td>
                    <td className={`px-2 py-2 text-right text-[12px] font-semibold tabular-nums ${loadTone(load)}`}>
                      {load != null ? `${load.toFixed(1)} t` : "—"}
                    </td>
                    <td className="px-2 py-2 text-right text-[11.5px] tabular-nums text-neutral-600">
                      {height != null ? `${height.toFixed(2)} m` : "—"}
                    </td>
                    <td className="px-2 py-2">
                      {st ? (
                        <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEGMENT_STATUS_CHIP[st.status]}`}>
                          {SEGMENT_STATUS_LABEL[st.status]}
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-neutral-300">no state</span>
                      )}
                      {st?.confidence != null && (
                        <span className="ml-1 text-[10px] text-neutral-400">{pct(st.confidence)}</span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2 text-right">
                        {editing === b.segment_id ? (
                          <RatingEditor bridge={b} onSaved={patchRow} />
                        ) : (
                          <button
                            onClick={() => setEditing(b.segment_id)}
                            className="rounded-md px-2 py-1 text-[10.5px] font-medium text-teal-700 hover:bg-teal-50"
                          >
                            Correct
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="border-t border-neutral-100 px-4 py-2 text-[10.5px] leading-relaxed text-neutral-400">
        Routing checks vehicle GVW against these ratings. Showing up to 100 —
        the API caps a page there.
      </div>
    </div>
  );
}
