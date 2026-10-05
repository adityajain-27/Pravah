"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchSchedulerStatus,
  toggleMasterScheduler,
  type SchedulerJobTelemetry,
  type SchedulerStatusResponse,
} from "@/lib/api/ops";
import { timeAgo } from "@/lib/format";

const JOB_LABELS: Record<string, { title: string; subtitle: string }> = {
  sachet_ingestion: {
    title: "SACHET CAP Alerts (7 NER States)",
    subtitle: "NDMA Geo/Met RSS feed ingestion & deduplication",
  },
  disruption_decay: {
    title: "Disruption Decay Sweep",
    subtitle: "Exponential alpha speed recovery on road segments",
  },
  district_connectivity: {
    title: "District Connectivity Matrix",
    subtitle: "External & internal district reachability index",
  },
  flood_prediction: {
    title: "Flood Risk Prediction",
    subtitle: "Live XGBoost flood & disruption inference",
  },
};

function formatExactTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export function SchedulerControl() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SchedulerStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetchSchedulerStatus()
      .then((res) => {
        setData(res);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Could not reach AI scheduler.");
        setLoading(false);
      });
  }, []);

  // Initial fetch on mount so the status dot on the icon reflects live state
  useEffect(() => {
    load();
  }, [load]);

  // Poll every 10s while the popover is open so the officer sees live ticks
  useEffect(() => {
    if (!open) return;
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [open, load]);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const isOn = data?.master_scheduler_state === "ON";

  const handleToggle = async () => {
    if (toggling) return;
    const nextEnabled = !isOn;
    setToggling(true);
    setError(null);
    try {
      const updated = await toggleMasterScheduler(nextEnabled);
      setData(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to toggle Master Scheduler.");
    } finally {
      setToggling(false);
    }
  };

  const jobs: SchedulerJobTelemetry[] = data?.all_jobs
    ? Object.values(data.all_jobs)
    : [];

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
        aria-label={`Master Scheduler (${data ? data.master_scheduler_state : "loading"})`}
        title={`Master Scheduler: ${data ? data.master_scheduler_state : "Checking..."}`}
      >
        {/* Clock / Scheduler Icon */}
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15.5 14" />
        </svg>
        {data && (
          <span
            className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-2 ring-[#07100e] ${
              isOn ? "bg-teal-400" : "bg-amber-400"
            }`}
          />
        )}
      </button>

      {open && (
        <div className="fixed right-4 top-14 z-[9999] w-[360px] overflow-hidden rounded-2xl bg-white shadow-[0_16px_48px_-16px_rgba(15,35,30,0.35)] ring-1 ring-neutral-200">
          {/* Header with Master Scheduler ON/OFF Switch */}
          <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50/70 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[13px] font-semibold text-neutral-900">
                  Master Scheduler
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
                    isOn
                      ? "bg-teal-500/15 text-teal-700 ring-1 ring-teal-500/30"
                      : "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isOn ? "bg-teal-500" : "bg-amber-500"
                    }`}
                  />
                  {data ? data.master_scheduler_state : "—"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                {isOn
                  ? "Background jobs are running on schedule"
                  : "Paused — no background jobs will run"}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isOn}
              disabled={loading || toggling || !data}
              onClick={handleToggle}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                isOn ? "bg-teal-600" : "bg-neutral-300"
              }`}
              title={isOn ? "Turn Master Scheduler OFF" : "Turn Master Scheduler ON"}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                  isOn ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Body: Per-Job Telemetry */}
          <div className="scrollbar-thin max-h-[380px] overflow-y-auto">
            {loading && !data && (
              <div className="flex flex-col gap-2 p-3.5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-100" />
                ))}
              </div>
            )}

            {error && (
              <div className="px-4 py-4 text-center">
                <p className="text-[11.5px] text-red-600">{error}</p>
                <button
                  onClick={load}
                  className="mt-2 rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-200"
                >
                  Retry
                </button>
              </div>
            )}

            {data && (
              <ul className="divide-y divide-neutral-100">
                {jobs.map((job) => {
                  const meta = JOB_LABELS[job.job_id] ?? {
                    title: job.job_id,
                    subtitle: job.description,
                  };
                  const statusDot =
                    job.last_status === "success"
                      ? "bg-emerald-500"
                      : job.last_status === "error"
                        ? "bg-red-500"
                        : "bg-neutral-300";

                  return (
                    <li key={job.job_id} className="px-4 py-3 hover:bg-neutral-50/60">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
                            <span className="truncate text-[12px] font-semibold text-neutral-900">
                              {meta.title}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate pl-3.5 text-[10.5px] text-neutral-400">
                            {meta.subtitle}
                          </p>
                        </div>

                        <span className="shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[10.5px] font-medium text-neutral-700">
                          Every {job.interval_minutes ?? "—"}m
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-3.5 text-[11px] text-neutral-500">
                        <div>
                          <span className="text-neutral-400">Last run: </span>
                          {job.last_run_at ? (
                            <span className="font-medium text-neutral-700">
                              {timeAgo(job.last_run_at)}{" "}
                              <span className="font-mono text-[10px] text-neutral-400">
                                ({formatExactTime(job.last_run_at)} IST)
                              </span>
                            </span>
                          ) : (
                            <span className="italic text-neutral-400">Never run</span>
                          )}
                        </div>

                        <div className="font-mono text-[10px] text-neutral-400">
                          Runs: {job.run_count}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-neutral-100 bg-neutral-50/50 px-4 py-2 text-[10.5px] text-neutral-400">
            <span>
              {data?.checked_at
                ? `Updated ${formatExactTime(data.checked_at)} IST`
                : "Connecting..."}
            </span>
            <button
              onClick={load}
              className="font-medium text-teal-700 hover:underline"
            >
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
