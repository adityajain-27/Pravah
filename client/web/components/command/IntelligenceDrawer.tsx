"use client";

import { useState } from "react";
import { useCommandCenterStore, selectIncidentById } from "@/store/commandCenterStore";
import { api } from "@/lib/api/client";
import type { InterventionRecommendation } from "@/lib/types/api";
import { IconX } from "@/components/command/icons";
import { IconClock, IconGauge, IconMapPin, IconShieldCheck } from "@/components/marketing/icons";

export function IntelligenceDrawer() {
  const incidents = useCommandCenterStore((s) => s.incidents);
  const selectedId = useCommandCenterStore((s) => s.selectedIncidentId);
  const selectIncident = useCommandCenterStore((s) => s.selectIncident);
  const refresh = useCommandCenterStore((s) => s.refresh);

  const [busy, setBusy] = useState(false);
  const [recommendations, setRecommendations] = useState<InterventionRecommendation[] | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);

  const incident = selectIncidentById(incidents, selectedId);
  if (!incident) return null;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
      selectIncident(null);
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  const getRecommendations = async () => {
    setLoadingRec(true);
    try {
      setRecommendations(await api.recommendIntervention(incident.incident_id));
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingRec(false);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex justify-end">
      <div className="pointer-events-auto glass-panel-light m-4 flex w-[360px] flex-col overflow-hidden rounded-2xl" role="dialog" aria-label="Incident intelligence">
        <div className="flex items-start justify-between border-b border-neutral-100 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
              {incident.primary_incident_type.replace(/_/g, " ")}
            </div>
            <h3 className="mt-0.5 text-[14px] font-semibold leading-snug text-neutral-900">
              {incident.road_name ?? incident.incident_id}
            </h3>
          </div>
          <button onClick={() => selectIncident(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900">
            <IconX className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-4">
          <dl className="grid grid-cols-2 gap-3 text-[12px]">
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconGauge className="h-3 w-3" /> Confidence</dt>
              <dd className="mt-1 text-[15px] font-semibold text-teal-600">{Math.round(incident.confidence * 100)}%</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconClock className="h-3 w-3" /> Reported</dt>
              <dd className="mt-1 text-[15px] font-semibold text-neutral-900">{new Date(incident.first_reported_at).toLocaleTimeString()}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconMapPin className="h-3 w-3" /> District</dt>
              <dd className="mt-1 text-[15px] font-semibold text-neutral-900">{incident.district ?? "—"}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconShieldCheck className="h-3 w-3" /> Status</dt>
              <dd className="mt-1 text-[15px] font-semibold capitalize text-neutral-900">{incident.verification_status.toLowerCase()}</dd>
            </div>
          </dl>

          <div className="mt-4">
            <button
              onClick={getRecommendations}
              disabled={loadingRec}
              className="w-full rounded-full border border-teal-200 bg-teal-50 px-3 py-2 text-[12px] font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-50"
            >
              {loadingRec ? "Asking the model…" : "Get AI intervention options"}
            </button>
          </div>

          {recommendations && (
            <ul className="mt-3 flex flex-col gap-2">
              {recommendations.map((r) => (
                <li key={r.option_id} className="rounded-xl border border-neutral-100 bg-neutral-50/60 px-3 py-2.5">
                  <p className="text-[12.5px] font-medium text-neutral-800">{r.title}</p>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    Utility {r.utility_score.toFixed(1)} · protects {r.affected_population_protected.toLocaleString("en-IN")} people · ~{r.implementation_time_hours}h
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex gap-2 border-t border-neutral-100 px-4 py-3">
          <button
            disabled={busy}
            onClick={() => act(() => api.verifyIncident(incident.incident_id))}
            className="flex-1 rounded-full bg-teal-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
          >
            Verify
          </button>
          <button
            disabled={busy}
            onClick={() => act(() => api.rejectIncident(incident.incident_id))}
            className="flex-1 rounded-full border border-neutral-200 px-3 py-2 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      </div>
    </div>
  );
}
