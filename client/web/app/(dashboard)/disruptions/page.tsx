"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  createDisruption,
  deleteDisruption,
  deleteAllDisruptions,
  type CreateDisruptionResponse,
} from "@/lib/api/incidents";
import { http } from "@/lib/api/http";
import type { Disruption } from "@/lib/types/api";
import { timeAgo } from "@/lib/format";
import { Chip, Empty, ErrorBar, Field, PageShell, RowSkeleton, Stat, StatStrip, Surface, SurfaceHead } from "@/components/ui/ix";
import { SEVERITY_COLOR } from "@/components/command/map/icons";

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

  const [confirmAll, setConfirmAll] = useState(false);
  const critical = disruptions.filter((d) => d.severity === "critical" || d.severity === "high").length;
  const segmentCount = disruptions.reduce((n, d) => n + (d.affected_segment_ids?.length ?? 0), 0);
  const zones = new Set(disruptions.map((d) => d.zone_name).filter(Boolean)).size;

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
    <PageShell
      eyebrow="Corridor control"
      title="Disruptions"
      subtitle="Log a closure or slowdown on a corridor. Affected segments and the routing engine update automatically."
      actions={
        <>
          {confirmAll ? (
            <>
              <button
                onClick={() => { setConfirmAll(false); handleDeleteAll(); }}
                disabled={deletingAll}
                className="ix-btn ix-btn-danger ix-btn-sm"
              >
                {deletingAll ? "Clearing & resetting routing…" : `Yes, clear all ${disruptions.length}`}
              </button>
              <button onClick={() => setConfirmAll(false)} className="ix-btn ix-btn-ghost ix-btn-sm">Cancel</button>
            </>
          ) : (
            <button
              onClick={() => setConfirmAll(true)}
              disabled={deletingAll || loading || disruptions.length === 0}
              className="ix-btn ix-btn-danger ix-btn-sm"
            >
              Clear all
            </button>
          )}
          <button onClick={load} disabled={loading || deletingAll} className="ix-btn ix-btn-quiet ix-btn-sm">
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </>
      }
    >
      <StatStrip>
        <Stat label="Active" value={disruptions.length} sub="open disruptions" tone="red" />
        <Stat label="High or critical" value={critical} sub="need attention first" tone="amber" />
        <Stat label="Segments affected" value={segmentCount} sub="road segments re-weighted" tone="violet" />
        <Stat label="Zones" value={zones} sub="districts touched" tone="sky" />
      </StatStrip>

      {loadError && <ErrorBar message={loadError} onRetry={load} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <form onSubmit={handleSubmit} className="ix-surface ix-surface-pad ix-sticky flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">Log a disruption</h2>
            <p className="ix-hint mt-0.5">Describe it in one line. We match the road and both landmarks.</p>
          </div>

          <Field label="Type">
            <select value={selectedType} onChange={(e) => setSelectedType(e.target.value)} className="ix-select">
              {DISRUPTION_TYPE_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
            <span className="ix-note !bg-[var(--ix-inset)] !text-[color:var(--ix-ink-2)] !shadow-none">{activeTypeOption.ruleSummary}</span>
          </Field>

          <Field label="Corridor" hint="<disaster> on <road> between <A> and <B>">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => {
                const val = e.target.value;
                setText(val);
                const prefixMatch = val.match(/^\s*(landslide|construction|traffic)\b/i);
                if (prefixMatch) setSelectedType(prefixMatch[1].toLowerCase());
              }}
              placeholder={activeTypeOption.placeholder}
              className="ix-textarea"
            />
            <div className="flex flex-wrap items-center gap-1">
              <span className="ix-hint">Fill an example:</span>
              {DISRUPTION_TYPE_OPTIONS.map((o) => (
                <button key={o.value} type="button" onClick={() => { setSelectedType(o.value); setText(o.placeholder); }} className="ix-btn ix-btn-ghost ix-btn-sm !h-7 !px-2.5 !text-[11.5px]">
                  {o.label}
                </button>
              ))}
            </div>
          </Field>

          {createError && <div className="ix-alert !mb-0">{createError}</div>}

          {createdResult && (
            <div className="ix-note space-y-1">
              <p className="font-semibold">
                #{createdResult.disruption?.disruption_id} logged · {createdResult.impacted_segments_count} segments · {createdResult.osrm_webhook?.synced_segments_count ?? 0} routing edges
              </p>
              {createdResult.speed_reduction?.description && <p>Rule: {createdResult.speed_reduction.description}</p>}
              {createdResult.corridor && (
                <p>{createdResult.corridor.highway_ref || "Road"} · {createdResult.corridor.landmark_a?.name || "—"} → {createdResult.corridor.landmark_b?.name || "—"}</p>
              )}
              <p className="font-medium">Routing {createdResult.osrm_webhook?.customized ? "updated — ready to route" : "pending, check the server console"}</p>
            </div>
          )}

          <button type="submit" disabled={!canSubmit} className="ix-btn ix-btn-primary w-full">
            {creating ? "Logging & updating routing…" : `Log ${activeTypeOption.label.toLowerCase()}`}
          </button>
        </form>

        <Surface>
          <SurfaceHead title="Active disruptions" hint={`${disruptions.length} open, newest first`} />
          {loading ? (
            <RowSkeleton />
          ) : disruptions.length === 0 ? (
            <Empty title="All corridors are clear" hint="Log a disruption on the left and it will appear here and on the Command Center map." />
          ) : (
            <ul className="ix-list">
              {disruptions.map((d) => {
                const isDeleting = deletingId === d.disruption_id;
                const c = SEVERITY_COLOR[d.severity];
                const n = d.affected_segment_ids?.length ?? 0;
                return (
                  <li key={d.disruption_id} className="ix-row flex-wrap" style={{ ["--rail" as string]: c }}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="ix-mono">#{d.disruption_id}</span>
                        <Chip color={c}>{d.type.replace(/_/g, " ")}</Chip>
                        <span className="ix-mono">{d.severity}</span>
                      </div>
                      <p className="ix-row-title mt-1.5 truncate">{d.title || d.description || `Disruption #${d.disruption_id}`}</p>
                      <div className="ix-row-meta">
                        {d.zone_name && <span>{d.zone_name}</span>}
                        <span>{n} {n === 1 ? "segment" : "segments"}</span>
                        <span>Started {timeAgo(d.started_at)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link href={`/disruptions/${d.disruption_id}`} className="ix-btn ix-btn-quiet ix-btn-sm">Details</Link>
                      <button onClick={() => handleDelete(d.disruption_id)} disabled={isDeleting || deletingAll} className="ix-btn ix-btn-danger ix-btn-sm">
                        {isDeleting ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>
      </div>
    </PageShell>
  );
}