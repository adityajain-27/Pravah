"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { FieldReport } from "@/lib/types/api";
import { timeAgo, titleize } from "@/lib/format";
import { ReporterTrust } from "@/components/command/ReporterTrust";
import { IconCheck } from "@/components/marketing/icons";
import { IconX } from "@/components/command/icons";

// Leaflet touches `window`, so the map is client-only.
const ReportLocationMap = dynamic(() => import("./ReportLocationMap"), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-neutral-100" />,
});

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-[12.5px]">
      <dt className="w-28 shrink-0 text-neutral-400">{label}</dt>
      <dd className="min-w-0 break-words text-neutral-800">{children}</dd>
    </div>
  );
}

interface Props {
  report: FieldReport;
  /** Open straight into the reject-reason form (the card's Reject button). */
  startRejecting?: boolean;
  busy: boolean;
  error?: string | null;
  onDecide: (status: "confirmed" | "rejected", note?: string) => void;
  onClose: () => void;
}

export function ReportReviewDialog({ report: r, startRejecting = false, busy, error, onDecide, onClose }: Props) {
  const [rejecting, setRejecting] = useState(startRejecting);
  const [note, setNote] = useState("");
  const hasPos = r.lat != null && r.lon != null;
  const place =
    [r.highway_ref, [r.landmark_a, r.landmark_b].filter(Boolean).join(" - ")].filter(Boolean).join(", ") || null;

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Review field report"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div>
            <h2 className="text-[16px] font-semibold text-neutral-900">{titleize(r.type)} · #{r.report_id}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] uppercase tracking-wide text-neutral-500">
              <span className="font-semibold">{r.severity}</span>·<span>{r.status}</span>
              <ReporterTrust reporterId={r.reporter_id} />
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900">
            <IconX className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
          {hasPos ? (
            <ReportLocationMap lat={r.lat as number} lon={r.lon as number} accuracyM={r.gps_accuracy_m} />
          ) : (
            <p className="rounded-xl bg-neutral-50 px-4 py-6 text-center text-[12.5px] text-neutral-400">No location recorded for this report.</p>
          )}

          <dl className="flex flex-col gap-2">
            <Row label="Captured">
              {new Date(r.captured_at).toLocaleString()} <span className="text-neutral-400">({timeAgo(r.captured_at)})</span>
            </Row>
            {hasPos && (
              <Row label="Coordinates">
                <span className="tabular-nums">{(r.lat as number).toFixed(5)}, {(r.lon as number).toFixed(5)}</span>
                {r.gps_accuracy_m != null && <span className="text-neutral-400"> · ±{Math.round(r.gps_accuracy_m)} m GPS</span>}
              </Row>
            )}
            {place && <Row label="Place">{place}</Row>}
            <Row label="Road match">
              {r.snapped_segment_id == null
                ? <span className="font-medium text-amber-600">Not snapped to a road</span>
                : <>Segment {r.snapped_segment_id}{r.snap_distance_m != null && ` · ${Math.round(r.snap_distance_m)} m from road`}</>}
            </Row>
            {r.description && <Row label="Reporter note">{r.description}</Row>}
            {r.ai_caption && <Row label="Photo caption (AI)">{r.ai_caption}</Row>}
            {r.incident_type && <Row label="Incident (AI)">{r.incident_type}</Row>}
            {r.confidence_score != null && <Row label="Confidence">{Math.round(r.confidence_score * 100)}%</Row>}
            <Row label="Photos">{r.photo_keys.length ? `${r.photo_keys.length} attached` : "None"}</Row>
            {r.review_note && <Row label="Reviewer note">{r.review_note}</Row>}
            {r.reviewed_at && <Row label="Reviewed">{new Date(r.reviewed_at).toLocaleString()}</Row>}
          </dl>
        </div>

        {r.status === "pending" ? (
          <div className="border-t border-neutral-100 px-5 py-4">
            {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p>}
            {rejecting ? (
              <div className="flex flex-col gap-2">
                <label htmlFor="reject-reason" className="text-[12px] font-medium text-neutral-700">
                  Reason for rejecting <span className="font-normal text-neutral-400">(required, max 500 characters)</span>
                </label>
                <textarea
                  id="reject-reason"
                  autoFocus
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  className="w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-[13px] focus:border-red-300 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    disabled={busy || note.trim().length === 0}
                    onClick={() => onDecide("rejected", note.trim())}
                    className="flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-[12px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <IconX className="h-3.5 w-3.5" /> Reject report
                  </button>
                  <button onClick={() => { setRejecting(false); setNote(""); }} className="rounded-full px-4 py-2 text-[12px] font-medium text-neutral-500 hover:text-neutral-900">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => onDecide("confirmed")} className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-4 py-2 text-[12px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                  <IconCheck className="h-3.5 w-3.5" /> Confirm
                </button>
                <button disabled={busy} onClick={() => setRejecting(true)} className="flex items-center gap-1.5 rounded-full bg-red-50 px-4 py-2 text-[12px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">
                  <IconX className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
