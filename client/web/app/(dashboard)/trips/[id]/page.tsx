"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TripRoutePanel } from "@/components/command/TripRoutePanel";
import { Chip, Empty, PageShell, Surface, SurfaceHead, TONE } from "@/components/ui/ix";
import { ApiError } from "@/lib/api/http";
import { fetchTrip, fetchTripReroutes } from "@/lib/api/dispatch";
import { num, timeAgo, titleize } from "@/lib/format";
import type { Trip, TripReroute, TripStatus } from "@/lib/types/api";

const TRIP_COLOR: Record<TripStatus, string> = {
  assigned: TONE.sky,
  in_transit: TONE.green,
  delayed: TONE.amber,
  delivered: TONE.slate,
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
    <div className="flex items-start justify-between gap-4 border-t border-[color:var(--ix-line)] py-2.5 text-[13px] first:border-t-0 first:pt-0">
      <dt className="shrink-0 text-[color:var(--ix-ink-3)]">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold text-[color:var(--ix-ink)]">{children}</dd>
    </div>
  );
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
    <PageShell
      eyebrow={trip ? `Trip · ${titleize(trip.status)}` : "Trip"}
      live={!!trip && trip.status !== "delivered"}
      title={`TR-${params.id}`}
      subtitle={trip ? `${trip.origin_name ?? "Origin"} → ${trip.destination_name ?? "Destination"}` : undefined}
      actions={<Link href="/dispatch" className="ix-btn ix-btn-quiet ix-btn-sm">Back to dispatch</Link>}
    >
      {loading && valid ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" aria-busy="true">
          <div className="ix-surface p-4"><div className="ix-skel h-96 w-full" /></div>
          <div className="ix-surface p-4"><div className="ix-skel h-96 w-full" /></div>
        </div>
      ) : notFound ? (
        <Surface><Empty title="Trip not found" hint="It may have been removed, or you may not have access to it." action={<Link href="/dispatch" className="ix-btn ix-btn-quiet ix-btn-sm">Back to dispatch</Link>} /></Surface>
      ) : error || !trip ? (
        <Surface>
          <Empty
            title={forbidden ? "You can't view this trip" : "Could not load this trip"}
            hint={error instanceof Error ? error.message : undefined}
            action={!forbidden ? <button onClick={() => { setLoading(true); load(); }} className="ix-btn ix-btn-quiet ix-btn-sm">Try again</button> : undefined}
          />
        </Surface>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <TripRoutePanel trip={trip} onRouteRetried={load} />

            <Surface>
              <SurfaceHead title="Reroute history" hint="Appears when a disruption blocks this trip's path" />
              {reroutes.length === 0 ? (
                <Empty title="Never rerouted" hint="This trip is still on its original plan." />
              ) : (
                <ol className="ix-list">
                  {reroutes.map((r) => {
                    const dKm = r.new_distance_km != null && r.previous_distance_km != null ? r.new_distance_km - r.previous_distance_km : null;
                    const dS = r.new_duration_s != null && r.previous_duration_s != null ? r.new_duration_s - r.previous_duration_s : null;
                    return (
                      <li key={r.reroute_id} className="ix-row !items-start" style={{ ["--rail" as string]: TONE.amber }}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="ix-row-title !text-[13px]" title={fmtDate(r.created_at)}>{timeAgo(r.created_at)}</span>
                            {r.disruption_id != null && (
                              <Link href={`/disruptions/${r.disruption_id}`} className="text-[12px] font-semibold text-[color:var(--ix-accent)] hover:underline">Disruption #{r.disruption_id}</Link>
                            )}
                          </div>
                          <p className="mt-1 text-[12.5px] text-[color:var(--ix-ink-2)]">{r.reason ?? "No reason recorded."}</p>
                          <p className="ix-mono mt-1.5">
                            {r.previous_distance_km != null ? `${r.previous_distance_km} km` : "—"} → {r.new_distance_km != null ? `${r.new_distance_km} km` : "—"}
                            {dKm != null && ` (${signed(dKm, "km")})`}
                            {" · "}
                            {r.previous_duration_s != null ? fmtDuration(r.previous_duration_s) : "—"} → {r.new_duration_s != null ? fmtDuration(r.new_duration_s) : "—"}
                            {dS != null && ` (${dS >= 0 ? "+" : "−"}${fmtDuration(Math.abs(dS))})`}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Surface>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <Surface pad>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">Summary</h2>
                <Chip color={TRIP_COLOR[trip.status]}>{titleize(trip.status)}</Chip>
              </div>
              <dl>
                <Row label="Planned distance">{trip.distance_km != null ? `${trip.distance_km} km` : "—"}</Row>
                {trip.current_distance_km != null && <Row label="Current distance">{`${trip.current_distance_km} km`}</Row>}
                <Row label="Departure">{trip.scheduled_departure_at ? fmtDate(trip.scheduled_departure_at) : "Depart now"}</Row>
                <Row label="ETA">{fmtDate(trip.eta)}</Row>
                <Row label="ETA (P90)">{fmtDate(trip.eta_p90)}</Row>
                {trip.actual_arrived_at && <Row label="Arrived">{fmtDate(trip.actual_arrived_at)}</Row>}
              </dl>
            </Surface>

            <Surface pad>
              <h2 className="mb-3 text-[14px] font-semibold text-[color:var(--ix-ink)]">Vehicle, load and driver</h2>
              <dl>
                <Row label="Vehicle">
                  {trip.vehicle ? (
                    <>
                      {trip.vehicle.reg_no}
                      <span className="block text-[11.5px] font-normal text-[color:var(--ix-ink-3)]">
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
                      <span className="block text-[11.5px] font-normal text-[color:var(--ix-ink-3)]">
                        {trip.shipment.priority ? `${titleize(trip.shipment.priority)} priority · ` : ""}
                        {titleize(trip.shipment.status)}
                      </span>
                    </>
                  ) : "—"}
                </Row>
                <Row label="Driver">{trip.driver?.name ?? "—"}</Row>
              </dl>
            </Surface>
          </div>
        </div>
      )}
    </PageShell>
  );
}