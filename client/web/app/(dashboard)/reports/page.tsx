"use client";

import { useEffect, useMemo, useState } from "react";
import { useCommandCenterStore } from "@/store/commandCenterStore";
import { api } from "@/lib/api/client";
import { CommandNav } from "@/components/command/CommandNav";
import type { SeverityLevel } from "@/lib/types/api";
import {
  IconTriangleAlert, IconClock, IconGauge, IconShieldCheck, IconCheck,
} from "@/components/marketing/icons";
import { IconX } from "@/components/command/icons";

const SEVERITY_STYLE: Record<SeverityLevel, string> = {
  LOW: "bg-sky-50 text-sky-600 ring-sky-100",
  MODERATE: "bg-amber-50 text-amber-600 ring-amber-100",
  HIGH: "bg-orange-50 text-orange-600 ring-orange-100",
  CRITICAL: "bg-red-50 text-red-600 ring-red-100",
};

type Filter = "pending" | "verified" | "rejected" | "all";

export default function VerificationQueuePage() {
  const connect = useCommandCenterStore((s) => s.connect);
  const refresh = useCommandCenterStore((s) => s.refresh);
  const incidents = useCommandCenterStore((s) => s.incidents);

  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  const [filter, setFilter] = useState<Filter>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pending = incidents.filter((i) => i.verification_status === "UNVERIFIED" || i.verification_status === "PENDING_VERIFICATION" || i.verification_status === "AI_ASSESSED").length;
    const verified = incidents.filter((i) => i.verification_status === "VERIFIED").length;
    const rejected = incidents.filter((i) => i.verification_status === "REJECTED").length;
    return { pending, verified, rejected };
  }, [incidents]);

  const visible = incidents.filter((inc) => {
    if (filter === "all") return true;
    if (filter === "pending") return ["UNVERIFIED", "PENDING_VERIFICATION", "AI_ASSESSED"].includes(inc.verification_status);
    if (filter === "verified") return inc.verification_status === "VERIFIED";
    return inc.verification_status === "REJECTED";
  });

  const decide = async (id: string, action: "verify" | "reject") => {
    setBusyId(id);
    try {
      await (action === "verify" ? api.verifyIncident(id) : api.rejectIncident(id));
      await refresh();
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Verification queue</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">Live incidents from the AI fusion engine, awaiting officer sign-off.</p>
          </div>
          <div className="glass-panel-light flex items-center divide-x divide-neutral-100 rounded-full text-[12px]">
            <span className="px-4 py-2 font-medium text-neutral-500">{counts.pending} <span className="text-neutral-400">pending</span></span>
            <span className="px-4 py-2 font-medium text-emerald-600">{counts.verified} <span className="text-neutral-400">verified</span></span>
            <span className="px-4 py-2 font-medium text-red-600">{counts.rejected} <span className="text-neutral-400">rejected</span></span>
          </div>
        </div>

        <div className="mb-4 flex items-center gap-1.5">
          {(["pending", "verified", "rejected", "all"] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium capitalize transition-colors ${filter === f ? "bg-teal-600 text-white" : "bg-white text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900"}`}>
              {f}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          {visible.length === 0 && (
            <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
              Nothing here right now.
            </div>
          )}
          {visible.map((inc) => (
            <div key={inc.incident_id} className="glass-panel-light flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                <IconTriangleAlert className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[13.5px] font-semibold text-neutral-900">{inc.road_name ?? inc.primary_incident_type.replace(/_/g, " ")}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_STYLE[inc.severity]}`}>{inc.severity}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                  <span className="flex items-center gap-1"><IconGauge className="h-3 w-3" /> {Math.round(inc.confidence * 100)}% confidence</span>
                  <span className="flex items-center gap-1"><IconShieldCheck className="h-3 w-3" /> {inc.verification_status.toLowerCase()}</span>
                  <span className="flex items-center gap-1"><IconClock className="h-3 w-3" /> {new Date(inc.first_reported_at).toLocaleString()}</span>
                  <span>{inc.district ?? "—"}, {inc.state ?? "—"}</span>
                </div>
              </div>
              <div className="flex shrink-0 gap-2 sm:w-auto">
                <button disabled={busyId === inc.incident_id} onClick={() => decide(inc.incident_id, "verify")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-2 text-[12px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 sm:flex-none">
                  <IconCheck className="h-3.5 w-3.5" /> Verify
                </button>
                <button disabled={busyId === inc.incident_id} onClick={() => decide(inc.incident_id, "reject")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-red-50 px-3.5 py-2 text-[12px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 sm:flex-none">
                  <IconX className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
