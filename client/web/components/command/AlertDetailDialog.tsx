"use client";

import { useEffect } from "react";
import type { Alert } from "@/lib/types/api";
import { timeAgo, titleize } from "@/lib/format";
import { IconX } from "@/components/command/icons";
import { IconTriangleAlert, IconClock, IconMapPin, IconRoute } from "@/components/marketing/icons";

interface Props {
  alert: Alert | null;
  onClose: () => void;
  onSelectDisruption?: (disruptionId: number) => void;
}

function formatFullDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? "—"
      : d.toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
  } catch {
    return "—";
  }
}

function timeUntil(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Expired";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `in ${hrs}h ${mins % 60}m`;
  return `in ${Math.floor(hrs / 24)}d ${hrs % 24}h`;
}

function getSeverityBadgeStyle(sev: string | null | undefined) {
  const s = (sev || "").toLowerCase();
  if (s === "emergency" || s === "extreme") {
    return "bg-rose-50 text-rose-700 ring-rose-200";
  }
  if (s === "critical" || s === "severe") {
    return "bg-amber-50 text-amber-700 ring-amber-200";
  }
  if (s === "warning" || s === "moderate") {
    return "bg-yellow-50 text-yellow-800 ring-yellow-200";
  }
  return "bg-sky-50 text-sky-700 ring-sky-200";
}

export function AlertDetailDialog({ alert: a, onClose, onSelectDisruption }: Props) {
  useEffect(() => {
    if (!a) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [a, onClose]);

  if (!a) return null;

  const tag = (a.source ?? a.tag ?? "sachet").toLowerCase();
  const isSachet = tag === "sachet";
  const label = a.headline ?? a.disruption_title ?? a.disruption_type ?? a.type;
  const description = a.description ?? a.disruption_description;
  const expiryTime = a.expires_at || a.expires || a.disruption_expected_clear_at;
  const effectiveTime = a.effective || a.disruption_started_at || a.created_at;

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-neutral-200"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                  isSachet
                    ? "bg-teal-50 text-teal-700 border-teal-200/80"
                    : "bg-purple-50 text-purple-700 border-purple-200/80"
                }`}
              >
                {tag}
              </span>
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${getSeverityBadgeStyle(
                  a.severity
                )}`}
              >
                {a.severity}
              </span>
              {a.category && (
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[10.5px] font-medium text-neutral-600">
                  {a.category}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                Active
              </span>
            </div>
            <h2
              id="alert-dialog-title"
              className="mt-2 text-[16px] font-semibold text-neutral-900 leading-snug break-words"
            >
              {label}
            </h2>
            {a.identifier && (
              <p className="mt-0.5 font-mono text-[11px] text-neutral-400 break-all select-all">
                {a.identifier}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
          >
            <IconX className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4 space-y-4 text-[12.5px]">
          {/* Description / Advisory */}
          {description ? (
            <div className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-3.5 text-neutral-700 leading-relaxed whitespace-pre-line">
              <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Official Advisory & Situation
              </h3>
              <p className="text-[12.5px] text-neutral-800">{description}</p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-neutral-200 p-3.5 text-center text-neutral-400">
              No advisory description provided in feed.
            </div>
          )}

          {/* Key metadata grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-neutral-100 p-3.5 bg-white">
            <div className="flex items-start gap-2.5">
              <IconMapPin className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Affected Location
                </dt>
                <dd className="font-medium text-neutral-800 break-words">
                  {a.area_desc || a.zone_name || "Region-wide"}
                  {a.state && <span className="text-neutral-500"> ({a.state})</span>}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <IconClock className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Valid Until (Expiry)
                </dt>
                <dd className="font-medium text-neutral-800">
                  {formatFullDate(expiryTime)}
                  {expiryTime && (
                    <span className="ml-1 text-[11px] font-semibold text-emerald-600">
                      ({timeUntil(expiryTime)})
                    </span>
                  )}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <IconTriangleAlert className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Urgency / Certainty
                </dt>
                <dd className="font-medium text-neutral-800">
                  {a.urgency || "Unknown"} · {a.certainty || "Unknown"}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <IconClock className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Effective From
                </dt>
                <dd className="font-medium text-neutral-800">
                  {formatFullDate(effectiveTime)}
                  <span className="ml-1 text-[11px] text-neutral-400">
                    ({timeAgo(effectiveTime)})
                  </span>
                </dd>
              </div>
            </div>
          </div>

          {/* Linked Road Disruption */}
          {a.disruption_id != null && (
            <div className="flex items-center justify-between rounded-xl border border-teal-200/80 bg-teal-50/60 p-3 text-teal-900">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconRoute className="h-4 w-4 text-teal-600 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-[12.5px] text-teal-950">
                    Linked Corridor Disruption #{a.disruption_id}
                  </p>
                  <p className="text-[11px] text-teal-700">
                    This official alert affects road segments and truck rerouting.
                  </p>
                </div>
              </div>
              {onSelectDisruption && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectDisruption(a.disruption_id!);
                    onClose();
                  }}
                  className="shrink-0 rounded-lg bg-teal-600 px-3 py-1.5 text-[11.5px] font-medium text-white hover:bg-teal-700 transition-colors shadow-xs"
                >
                  View Details
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-neutral-100 bg-neutral-50/50 px-5 py-3">
          <span className="text-[11px] text-neutral-400">
            Source: {isSachet ? "NDMA SACHET CAP Feed (CAP-1.2)" : "Pravah Intelligence Model"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white border border-neutral-200 px-3.5 py-1.5 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 transition-colors shadow-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
