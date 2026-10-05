"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CommandNav } from "@/components/command/CommandNav";
import { TripRoutePanel } from "@/components/command/TripRoutePanel";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/http";
import { fetchTrip, fetchTripReroutes } from "@/lib/api/dispatch";
import { num, timeAgo, titleize } from "@/lib/format";
import type { Trip, TripReroute, TripStatus } from "@/lib/types/api";

const TRIP_STATUS_STYLE: Record<TripStatus, string> = {
  assigned: "bg-sky-50 text-sky-600 ring-sky-100",
  in_transit: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  delayed: "bg-amber-50 text-amber-600 ring-amber-100",
  delivered: "bg-neutral-50 text-neutral-500 ring-neutral-100",
};

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

const fmtDuration = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

const signed = (v: number, unit: string) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} ${unit}`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-[12.5px]">
      <dt className="shrink-0 text-neutral-400">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-neutral-900">{children}</dd>
    </div>
  );
}

function DarkState({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-[#07100e]">{children}</div>;
}

export default function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const valid = /^\d+$/.test(params.id ?? "");
  const id = valid ? Number(params.id) : null;

  const [trip, setTrip] = useState<Trip | null>(null);
  const [reroutes, setReroutes] = useState<TripReroute[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(valid);

  const load = useCallback(async () => {
    if (id === null) return;
    setError(null);
    try {
      const [t, r] = await Promise.all([fetchTrip(id), fetchTripReroutes(id).catch(() => [])]);
      setTrip(t);
      setReroutes(r);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const notFound = !valid || (error instanceof ApiError && error.status === 404);
  const forbidden = error instanceof ApiError && error.status === 403;

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold text-neutral-900">Trip TR-{params.id}</h1>
            {trip && (
              <p className="mt-0.5 text-[13px] text-neutral-500">
                {trip.origin_name ?? "Origin"} → {trip.destination_name ?? "Destination"}
              </p>
            )}
          </div>
          <Link
            href="/dispatch"
            className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900"
          >
            Back to dispatch
          </Link>
        </div>

        {loading && valid ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" aria-busy="true">
            <div className="rounded-2xl bg-[#07100e] p-4"><Skeleton className="h-96 w-full" /></div>
            <div className="rounded-2xl bg-[#07100e] p-4"><Skeleton className="h-96 w-full" /></div>
          </div>
        ) : notFound ? (
          <DarkState>
            <EmptyState title="Trip not found" body="It may have been removed, or you may not have access to it." />
          </DarkState>
        ) : error || !trip ? (
          <DarkState>
            <ErrorState
              kind={forbidden ? "forbidden" : "generic"}
              title={forbidden ? "You can't view this trip" : "Could not load this trip"}
              body={error instanceof Error ? error.message : undefined}
              onRetry={() => { setLoading(true); load(); }}
            />
          </DarkState>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-5">
              <TripRoutePanel trip={trip} onRouteRetried={load} />

              <section className="glass-panel-light rounded-2xl">
                <h2 className="border-b border-neutral-100 px-5 py-3.5 text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
                  Reroute history
                </h2>
                {reroutes.length === 0 ? (
                  <p className="px-5 py-6 text-[12.5px] text-neutral-400">
                    This trip has not been rerouted. Reroutes appear here when a disruption blocks its path.
                  </p>
                ) : (
                  <ol className="divide-y divide-neutral-100">
                    {reroutes.map((r) => {
                      const dKm = r.new_distance_km != null && r.previous_distance_km != null ? r.new_distance_km - r.previous_distance_km : null;
                      const dS = r.new_duration_s != null && r.previous_duration_s != null ? r.new_duration_s - r.previous_duration_s : null;
                      return (
                        <li key={r.reroute_id} className="px-5 py-3.5 text-[12.5px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-neutral-900" title={fmtDate(r.created_at)}>
                              {timeAgo(r.created_at)}
                            </span>
                            {r.disruption_id != null && (
                              <Link href={`/disruptions/${r.disruption_id}`} className="font-medium text-teal-600 hover:text-teal-500">
                                Disruption #{r.disruption_id}
                              </Link>
                            )}
                          </div>
                          <p className="mt-1 text-neutral-500">{r.reason ?? "No reason recorded."}</p>
                          <p className="mt-1 text-[11.5px] tabular-nums text-neutral-400">
                            {r.previous_distance_km != null ? `${r.previous_distance_km} km` : "—"} → {r.new_distance_km != null ? `${r.new_distance_km} km` : "—"}
                            {dKm != null && ` (${signed(dKm, "km")})`}
                            {" · "}
                            {r.previous_duration_s != null ? fmtDuration(r.previous_duration_s) : "—"} → {r.new_duration_s != null ? fmtDuration(r.new_duration_s) : "—"}
                            {dS != null && ` (${dS >= 0 ? "+" : "−"}${fmtDuration(Math.abs(dS))})`}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>

            <div className="flex min-w-0 flex-col gap-5">
              <section className="glass-panel-light rounded-2xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">Summary</h2>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${TRIP_STATUS_STYLE[trip.status]}`}>
                    {titleize(trip.status)}
                  </span>
                </div>
                <dl className="mt-3 flex flex-col gap-2">
                  <Row label="Planned distance">{trip.distance_km != null ? `${trip.distance_km} km` : "—"}</Row>
                  {trip.current_distance_km != null && <Row label="Current distance">{`${trip.current_distance_km} km`}</Row>}
                  <Row label="Departure">{trip.scheduled_departure_at ? fmtDate(trip.scheduled_departure_at) : "Depart now"}</Row>
                  <Row label="ETA">{fmtDate(trip.eta)}</Row>
                  <Row label="ETA (P90)">{fmtDate(trip.eta_p90)}</Row>
                  {trip.actual_arrived_at && <Row label="Arrived">{fmtDate(trip.actual_arrived_at)}</Row>}
                </dl>
              </section>

              <section className="glass-panel-light rounded-2xl p-5">
                <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">Vehicle, load and driver</h2>
                <dl className="mt-3 flex flex-col gap-2">
                  <Row label="Vehicle">
                    {trip.vehicle ? (
                      <>
                        {trip.vehicle.reg_no}
                        <span className="block text-[11.5px] font-normal text-neutral-400">
                          {titleize(trip.vehicle.type)}
                          {num(trip.vehicle.gvw_tonnes) != null && ` · ${num(trip.vehicle.gvw_tonnes)} t`}
                          {num(trip.vehicle.height_m) != null && ` · ${num(trip.vehicle.height_m)} m high`}
                        </span>
                      </>
                    ) : `#${trip.vehicle_id}`}
                  </Row>
                  <Row label="Shipment">
                    {trip.shipment ? (
                      <>
                        #{trip.shipment.shipment_id} · {titleize(trip.shipment.commodity_type)}
                        <span className="block text-[11.5px] font-normal text-neutral-400">
                          {trip.shipment.priority ? `${titleize(trip.shipment.priority)} priority · ` : ""}
                          {titleize(trip.shipment.status)}
                        </span>
                      </>
                    ) : "—"}
                  </Row>
                  <Row label="Driver">{trip.driver?.name ?? "—"}</Row>
                </dl>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
