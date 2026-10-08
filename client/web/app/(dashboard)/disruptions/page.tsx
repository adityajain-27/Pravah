"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CommandNav } from "@/components/command/CommandNav";
import {
  createDisruption,
  deleteDisruption,
  deleteAllDisruptions,
  type CreateDisruptionResponse,
} from "@/lib/api/incidents";
import { http } from "@/lib/api/http";
import type { Disruption } from "@/lib/types/api";
import { timeAgo } from "@/lib/format";

const DISRUPTION_TYPE_OPTIONS = [
  {
    value: "landslide",
    label: "Landslide",
    ruleSummary: "Speed → 1.0 km/h · Rate → 0.01 (Corridor Blockage)",
    placeholder: "Landslide on NH-13 between Bhalukpong and Bomdila",
  },
  {
    value: "construction",
    label: "Construction",
    ruleSummary: "Speed → 1.0 km/h · Rate → 0.01 (Corridor Blockage)",
    placeholder: "Construction on NH-27 between Guwahati and Nagaon",
  },
  {
    value: "traffic",
    label: "Traffic",
    ruleSummary: "Speed → −30% (70% of current) · Rate → −20% (80% of current)",
    placeholder: "Traffic on NH-6 between Guwahati and Shillong",
  },
] as const;

export default function DisruptionsPage() {
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedType, setSelectedType] = useState<string>("landslide");
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<CreateDisruptionResponse | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);

  const activeTypeOption =
    DISRUPTION_TYPE_OPTIONS.find((opt) => opt.value === selectedType) ?? DISRUPTION_TYPE_OPTIONS[0];

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data } = await http.paginated<Disruption[]>("/disruptions?status=active&limit=100");
      setDisruptions(data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load disruptions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canSubmit = text.trim().length >= 5 && !creating && !deletingAll;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setCreating(true);
    setCreateError(null);
    setCreatedResult(null);

    try {
      let normalizedText = text.trim();
      if (/^on\s+/i.test(normalizedText)) {
        normalizedText = `${activeTypeOption.label} ${normalizedText}`;
      }
      const res = await createDisruption({
        text: normalizedText,
        type: selectedType,
      });
      setCreatedResult(res);
      setText("");
      await load();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Failed to log disruption.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setLoadError(null);
    try {
      await deleteDisruption(id);
      if (createdResult?.disruption?.disruption_id === id) {
        setCreatedResult(null);
      }
      await load();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : `Failed to delete disruption #${id}.`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteAll = async () => {
    setDeletingAll(true);
    setLoadError(null);
    try {
      await deleteAllDisruptions();
      setCreatedResult(null);
      await load();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to bulk delete disruptions.");
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Disruptions</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Log corridor disruptions (Landslide, Construction, Traffic) and trigger 4-column OSRM customization.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={handleDeleteAll}
              disabled={deletingAll || loading || disruptions.length === 0}
              className="rounded-full bg-red-600 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-red-700 disabled:opacity-40"
            >
              {deletingAll ? "Deleting All & Resetting OSRM…" : "Delete All Disruptions"}
            </button>
            <button
              onClick={load}
              disabled={loading || deletingAll}
              className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:opacity-50"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-[12.5px] text-red-700 ring-1 ring-red-100">
            <span>{loadError}</span>
            <button onClick={load} className="font-semibold">
              Retry
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[400px_1fr]">
          {/* Left Panel: Minimal Corridor Disruption Logger */}
          <form onSubmit={handleSubmit} className="glass-panel-light flex flex-col gap-4 rounded-2xl p-5 h-fit">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              Log Corridor Disruption
            </h2>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-neutral-500">Disruption Type</label>
              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] font-medium text-neutral-900 outline-none focus:border-teal-400"
              >
                {DISRUPTION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span className="mt-1.5 block rounded-lg bg-neutral-50 px-2.5 py-1.5 text-[11px] font-medium text-neutral-600 ring-1 ring-neutral-200/70">
                {activeTypeOption.ruleSummary}
              </span>
            </div>

            <div>
              <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">
                Corridor Pattern (&lt;Disaster&gt; on &lt;Road&gt; between &lt;A&gt; and &lt;B&gt;)
              </span>
              <textarea
                rows={3}
                value={text}
                onChange={(e) => {
                  const val = e.target.value;
                  setText(val);
                  const prefixMatch = val.match(/^\s*(landslide|construction|traffic)\b/i);
                  if (prefixMatch) {
                    setSelectedType(prefixMatch[1].toLowerCase());
                  }
                }}
                placeholder={activeTypeOption.placeholder}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
              <div className="mt-1.5 space-y-0.5 text-[11px] text-neutral-400">
                <p>Required format: &lt;disaster_name&gt; on &lt;road_name&gt; between &lt;a&gt; and &lt;b&gt;</p>
                <p>· &ldquo;Landslide on NH-13 between Bhalukpong and Bomdila&rdquo;</p>
                <p>· &ldquo;Construction on NH-27 between Guwahati and Nagaon&rdquo;</p>
                <p>· &ldquo;Traffic on NH-6 between Guwahati and Shillong&rdquo;</p>
              </div>
            </div>

            {createError && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700 ring-1 ring-red-100">
                {createError}
              </div>
            )}

            {createdResult && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-800 ring-1 ring-emerald-200 space-y-1">
                <p className="font-semibold">
                  Disruption #{createdResult.disruption?.disruption_id} logged ({createdResult.impacted_segments_count} segments ·{" "}
                  {createdResult.osrm_webhook?.synced_segments_count ?? 0} OSRM edges)
                </p>
                {createdResult.speed_reduction?.description && (
                  <p className="text-[11px] text-emerald-700">
                    Rule: {createdResult.speed_reduction.description}
                  </p>
                )}
                {createdResult.corridor && (
                  <p className="text-[11px] text-emerald-700">
                    Corridor: {createdResult.corridor.highway_ref || "Road"} ·{" "}
                    {createdResult.corridor.landmark_a?.name || "—"} → {createdResult.corridor.landmark_b?.name || "—"}
                  </p>
                )}
                <p className="text-[11px] font-medium">
                  OSRM Customized:{" "}
                  {createdResult.osrm_webhook?.customized ? "Yes (Ready to route)" : "Pending / Check console"}
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-full bg-red-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-red-500 disabled:opacity-40"
            >
              {creating ? "Logging & Customizing OSRM…" : `Log ${activeTypeOption.label} Disruption`}
            </button>
          </form>

          {/* Right Panel: Active Disruptions List with Delete & Bulk Delete */}
          <div className="glass-panel-light flex flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
                Active Disruptions
              </h2>
              <span className="text-[12px] text-neutral-400">{disruptions.length} active</span>
            </div>

            {loading ? (
              <div className="flex flex-col gap-2 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-100" />
                ))}
              </div>
            ) : disruptions.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <p className="text-[13.5px] font-medium text-neutral-700">No active disruptions</p>
                <p className="max-w-sm text-[12px] text-neutral-400">
                  Log a corridor disruption on the left to update segment speeds &amp; rates and customize OSRM.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {disruptions.map((d) => {
                  const isDeleting = deletingId === d.disruption_id;
                  return (
                    <li
                      key={d.disruption_id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[12.5px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-semibold text-neutral-500">
                            #{d.disruption_id}
                          </span>
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-red-600 ring-1 ring-inset ring-red-100">
                            {d.type.replace(/_/g, " ")}
                          </span>
                          <span className="text-[11.5px] text-neutral-400">
                            {d.affected_segment_ids?.length ?? 0} segments
                          </span>
                          <span className="text-[11px] text-neutral-400">· {timeAgo(d.started_at)}</span>
                        </div>
                        <p className="mt-1 truncate font-medium text-neutral-900">
                          {d.title || d.description || `Disruption #${d.disruption_id}`}
                        </p>
                      </div>

                      <Link
                        href={`/disruptions/${d.disruption_id}`}
                        className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-medium text-teal-600 ring-1 ring-neutral-200 hover:text-teal-500"
                      >
                        Details
                      </Link>
                      <button
                        onClick={() => handleDelete(d.disruption_id)}
                        disabled={isDeleting || deletingAll}
                        className="shrink-0 rounded-full bg-red-600 px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {isDeleting ? "Resetting & Customizing…" : "Delete"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
