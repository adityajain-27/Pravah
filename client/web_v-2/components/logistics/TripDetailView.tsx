"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, CheckmarkCircle02Icon, Clock01Icon, ShippingTruck01Icon } from "@hugeicons/core-free-icons";
import { MapCanvas, MapLegend, RerouteOverlay, TruckMarker, useTripTrack } from "@/components/map";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchTripGpsHistory } from "@/lib/api/ops";
import { fetchTripReroutes } from "@/lib/api/dispatch";
import { getTrip } from "@/lib/api/logistics";
import { useFormat, useT } from "@/lib/i18n";
import { lineCoords, pointCoords, type GeoJsonGeometry, type Trip, type TripReroute } from "@/lib/types/api";
import { FitPath, PointPin, TrailLine } from "./MapParts";
import { TripRouteResult } from "./TripRouteResult";
import { ApiErrorState, DISPATCH_ROLES, fmtDuration, nz, ShipmentStatusChip, TripStatusChip, useResource, useRole } from "./shared";

function parseGeom(g: GeoJsonGeometry | string | null | undefined): GeoJsonGeometry | null {
  if (!g) return null;
  if (typeof g !== "string") return g;
  try {
    return JSON.parse(g) as GeoJsonGeometry;
  } catch {
    return null;
  }
}

type View = { kind: "current" } | { kind: "reroute"; id: number };
type Show = "both" | "old" | "new";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-sm">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-end text-ink">{children}</dd>
    </div>
  );
}

export function TripDetailView() {
  const t = useT("logistics");
  const c = useT("common");
  const f = useFormat();
  const params = useParams<{ id: string }>();
  const role = useRole();
  const canRetry = !!role && DISPATCH_ROLES.includes(role);
  const valid = /^\d+$/.test(params.id ?? "");
  const id = valid ? Number(params.id) : null;

  const tripFetcher = useCallback(() => (id === null ? Promise.reject(new Error("bad id")) : getTrip(id)), [id]);
  const reroutesFetcher = useCallback(() => (id === null ? Promise.resolve([] as TripReroute[]) : fetchTripReroutes(id)), [id]);
  const trailFetcher = useCallback(() => (id === null ? Promise.resolve([]) : fetchTripGpsHistory(id, 500)), [id]);
  const trip = useResource(tripFetcher);
  const reroutes = useResource(reroutesFetcher);
  const trail = useResource(trailFetcher);

  const [view, setView] = useState<View>({ kind: "current" });
  const [show, setShow] = useState<Show>("both");
  const [mountedAt] = useState(() => Date.now());

  const data = trip.data;
  const live = data && data.status !== "delivered" ? id : null;
  const track = useTripTrack(live);

  const planned = useMemo(() => lineCoords(data?.planned_route_geom), [data?.planned_route_geom]);
  const currentRoute = useMemo(() => lineCoords(data?.current_route_geom), [data?.current_route_geom]);
  const list = reroutes.data ?? [];
  const chosen = view.kind === "reroute" ? list.find((r) => r.reroute_id === view.id) ?? null : null;

  const paths = useMemo(() => {
    if (chosen) return { old: lineCoords(chosen.previous_route_geom), fresh: lineCoords(chosen.new_route_geom) };
    if (currentRoute) return { old: planned, fresh: currentRoute };
    return { old: null, fresh: planned };
  }, [chosen, currentRoute, planned]);
  const hasOld = !!paths.old && !!paths.fresh;
  const fitPaths = [paths.old, paths.fresh].filter((p): p is [number, number][] => !!p);

  const trailPath = useMemo(() => {
    const pts: [number, number][] = [];
    for (const p of trail.data ?? []) {
      const pc = pointCoords(p.geom);
      if (pc) pts.push([pc.lat, pc.lon]);
    }
    return pts;
  }, [trail.data]);

  // Seed from the trip's last stored ping until the socket delivers a live one.
  const seedPc = pointCoords(parseGeom(data?.latest_gps_ping?.geom));
  const seed = seedPc && data?.latest_gps_ping ? { pos: [seedPc.lat, seedPc.lon] as [number, number], ts: Date.parse(data.latest_gps_ping.ts) } : null;
  const position = track.position ?? seed?.pos ?? null;
  const stale = track.position ? track.stale : seed ? mountedAt - seed.ts > 120_000 : false;
  const lastPing = track.lastPingAt ?? seed?.ts ?? null;

  if (!valid) {
    return (
      <>
        <PageHeader title={t("trip.title", { id: params.id ?? "" })} />
        <ApiErrorState error={new Error("invalid id")} titleKey="trip.badId" />
      </>
    );
  }

  const onRouteUpdated = (next: Trip) => trip.mutate((d) => (d ? { ...d, ...next } : d));

  return (
    <>
      <PageHeader
        title={t("trip.title", { id: params.id })}
        description={data ? `${data.origin_name ?? "?"} → ${data.destination_name ?? "?"}` : undefined}
        actions={
          <Button asChild variant="secondary">
            <Link href={role === "driver" ? "/my-trip" : "/dispatch"}>
              <HugeiconsIcon icon={ArrowLeft01Icon} size={16} aria-hidden="true" className="rtl:rotate-180" />
              {c("actions.back")}
            </Link>
          </Button>
        }
      />
      <div className="p-4 lg:p-6">
        {trip.error && !data ? (
          <ApiErrorState error={trip.error} onRetry={trip.reload} />
        ) : !data ? (
          <div aria-busy="true" aria-label={c("states.loading")} className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Skeleton className="h-96 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              {trip.error ? <ApiErrorState error={trip.error} onRetry={trip.reload} className="py-3" /> : null}
              <div className="relative h-80 overflow-hidden rounded-panel border border-line md:h-[26rem]">
                <MapCanvas>
                  <RerouteOverlay oldPath={show === "new" ? null : paths.old} newPath={show === "old" ? null : paths.fresh} />
                  {fitPaths.length > 0 ? <FitPath paths={fitPaths} token={`${data.trip_id}:${chosen?.reroute_id ?? "cur"}:${currentRoute ? 1 : 0}`} /> : null}
                  {trailPath.length > 1 ? <TrailLine path={trailPath} /> : null}
                  {data.origin ? <PointPin position={[data.origin.lat, data.origin.lng]} letter="A" label={data.origin_name ?? t("trip.origin")} /> : null}
                  {data.destination ? <PointPin position={[data.destination.lat, data.destination.lng]} letter="B" label={data.destination_name ?? t("trip.destination")} /> : null}
                  <TruckMarker tripId={data.trip_id} position={position} heading={track.heading} stale={stale} />
                </MapCanvas>
                <MapLegend className="absolute bottom-2 start-2 z-[500]" sections={{ roads: false, heat: false, markers: true, reroute: true }} />
              </div>

              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("trip.pathToggle")}>
                {(["both", "old", "new"] as const).map((s) => (
                  <Button key={s} size="sm" variant={show === s ? "primary" : "secondary"} aria-pressed={show === s} disabled={!hasOld && s !== "both"} onClick={() => setShow(s)}>
                    {t(`trip.show.${s}`)}
                  </Button>
                ))}
                <p className="min-w-0 text-xs text-ink-3" aria-live="polite">
                  {!paths.fresh ? t("trip.noPath") : track.connected ? t("trip.liveOn") : t("trip.liveOff")}
                  {lastPing ? ` · ${t("trip.lastPing", { time: f.time(lastPing, { timeStyle: "short" }) })}` : position ? "" : ` · ${t("trip.noPing")}`}
                </p>
              </div>

              {data.planned_route_geom === null ? (
                <Panel rail header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("trip.routeStatus")}</h2></PanelHeader>}>
                  <PanelBody>
                    <TripRouteResult trip={data} canRetry={canRetry} onUpdated={onRouteUpdated} showMap={false} />
                  </PanelBody>
                </Panel>
              ) : null}

              <Panel header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("trip.reroutes")}</h2></PanelHeader>}>
                <PanelBody>
                  {reroutes.error && !reroutes.data ? (
                    <ApiErrorState error={reroutes.error} onRetry={reroutes.reload} className="py-3" />
                  ) : !reroutes.data ? (
                    <Skeleton className="h-16 w-full" />
                  ) : list.length === 0 ? (
                    <EmptyState title={t("trip.noReroutes")} body={t("trip.noReroutesBody")} className="py-4" />
                  ) : (
                    <ol className="flex flex-col gap-3">
                      {list.map((r) => {
                        const dKm = r.new_distance_km !== null && r.previous_distance_km !== null ? r.new_distance_km - r.previous_distance_km : null;
                        const dS = r.new_duration_s !== null && r.previous_duration_s !== null ? r.new_duration_s - r.previous_duration_s : null;
                        const active = view.kind === "reroute" && view.id === r.reroute_id;
                        return (
                          <li key={r.reroute_id} className="rounded-control border border-line p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="text-sm font-medium text-ink">{f.time(r.created_at, { dateStyle: "medium", timeStyle: "short" })}</p>
                              <Button size="sm" variant={active ? "primary" : "secondary"} aria-pressed={active} onClick={() => { setView(active ? { kind: "current" } : { kind: "reroute", id: r.reroute_id }); setShow("both"); }}>
                                {active ? t("trip.showCurrent") : t("trip.showReroute")}
                              </Button>
                            </div>
                            <p className="mt-1 break-words text-sm text-ink-2">{r.reason ?? t("trip.reasonNone")}</p>
                            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-ink-2 sm:grid-cols-2">
                              <div>
                                <dt className="inline text-ink-3">{t("trip.distance")}: </dt>
                                <dd className="inline tabular-nums">
                                  {r.previous_distance_km !== null ? `${r.previous_distance_km} km` : t("common.notReported")} → {r.new_distance_km !== null ? `${r.new_distance_km} km` : t("common.notReported")}
                                  {dKm !== null ? ` (${dKm >= 0 ? "+" : "−"}${Math.abs(dKm).toFixed(1)} km)` : ""}
                                </dd>
                              </div>
                              <div>
                                <dt className="inline text-ink-3">{t("trip.duration")}: </dt>
                                <dd className="inline tabular-nums">
                                  {r.previous_duration_s !== null ? fmtDuration(r.previous_duration_s) : t("trip.durationNotStored")} → {r.new_duration_s !== null ? fmtDuration(r.new_duration_s) : t("common.notReported")}
                                  {dS !== null ? ` (${dS >= 0 ? "+" : "−"}${fmtDuration(Math.abs(dS))})` : ""}
                                </dd>
                              </div>
                              {r.disruption_id !== null ? (
                                <div className="sm:col-span-2">
                                  <dt className="inline text-ink-3">{t("trip.disruption")}: </dt>
                                  <dd className="inline"><Link href={`/disruptions/${r.disruption_id}`} className="underline decoration-brand underline-offset-4">#{r.disruption_id}</Link></dd>
                                </div>
                              ) : null}
                            </dl>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </PanelBody>
              </Panel>
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <Panel rail header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("trip.summary")}</h2><TripStatusChip status={data.status} /></PanelHeader>}>
                <PanelBody>
                  <dl className="flex flex-col gap-2">
                    <Row label={t("route.distance")}>{data.distance_km !== null ? `${f.number(data.distance_km, { maximumFractionDigits: 1 })} km` : t("common.notReported")}</Row>
                    {data.current_distance_km !== null ? <Row label={t("trip.currentDistance")}>{`${f.number(data.current_distance_km, { maximumFractionDigits: 1 })} km`}</Row> : null}
                    <Row label={t("route.eta")}>{data.eta ? f.time(data.eta, { dateStyle: "medium", timeStyle: "short" }) : t("common.notReported")}</Row>
                    <Row label={t("route.etaP90")}>{data.eta_p90 ? f.time(data.eta_p90, { dateStyle: "medium", timeStyle: "short" }) : t("common.notReported")}</Row>
                    <Row label={t("trip.speed")}>{track.speedKmh !== null ? `${Math.round(track.speedKmh)} km/h` : t("common.notReported")}</Row>
                  </dl>
                </PanelBody>
              </Panel>

              <Panel header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("trip.timeline")}</h2></PanelHeader>}>
                <PanelBody>
                  <ol className="flex flex-col gap-3">
                    {(() => {
                      const order = { assigned: 0, in_transit: 1, delayed: 1, delivered: 2 } as const;
                      const at = order[data.status];
                      const steps = [
                        { key: "assigned", icon: Clock01Icon, note: data.scheduled_departure_at ? t("trip.scheduled", { time: f.time(data.scheduled_departure_at, { dateStyle: "medium", timeStyle: "short" }) }) : t("trip.departNow") },
                        { key: "in_transit", icon: ShippingTruck01Icon, note: data.status === "delayed" ? t("tripStatus.delayed") : null },
                        { key: "delivered", icon: CheckmarkCircle02Icon, note: data.actual_arrived_at ? f.time(data.actual_arrived_at, { dateStyle: "medium", timeStyle: "short" }) : data.eta ? t("trip.expected", { time: f.time(data.eta, { dateStyle: "medium", timeStyle: "short" }) }) : null },
                      ];
                      return steps.map((s, i) => {
                        const state = i < at || (i === at && data.status === "delivered") ? "done" : i === at ? "current" : "upcoming";
                        return (
                          <li key={s.key} aria-current={state === "current" ? "step" : undefined} className="flex items-start gap-2">
                            <HugeiconsIcon icon={s.icon} size={18} aria-hidden="true" className={state === "upcoming" ? "mt-0.5 text-ink-3" : "mt-0.5 text-ink"} />
                            <div className="min-w-0">
                              <p className={state === "upcoming" ? "text-sm text-ink-3" : "text-sm font-medium text-ink"}>
                                {t(`tripStatus.${s.key}`)} <span className="text-xs font-normal text-ink-2">({t(`trip.step.${state}`)})</span>
                              </p>
                              {s.note ? <p className="break-words text-xs text-ink-2">{s.note}</p> : null}
                            </div>
                          </li>
                        );
                      });
                    })()}
                  </ol>
                  <p className="mt-3 text-xs text-ink-3">{t("trip.timelineNote")}</p>
                </PanelBody>
              </Panel>

              <Panel header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("trip.people")}</h2></PanelHeader>}>
                <PanelBody>
                  <dl className="flex flex-col gap-2">
                    <Row label={t("trip.shipment")}>
                      {data.shipment ? (
                        <span className="flex flex-col items-end gap-1">
                          <span>#{data.shipment.shipment_id} · {t(`commodity.${data.shipment.commodity_type}`)}{data.shipment.priority ? ` · ${t(`priority.${data.shipment.priority}`)}` : ""}</span>
                          <ShipmentStatusChip status={data.shipment.status} />
                        </span>
                      ) : t("common.notReported")}
                    </Row>
                    <Row label={t("trip.vehicle")}>
                      {data.vehicle ? (
                        <span className="flex flex-col items-end">
                          <span>{data.vehicle.reg_no}</span>
                          <span className="text-xs text-ink-2">
                            {t("fleetColumns.height")}: {nz(data.vehicle.height_m) === null ? t("common.notSet") : `${nz(data.vehicle.height_m)} m`} · {t("fleetColumns.weight")}: {nz(data.vehicle.gvw_tonnes) === null ? t("common.notSet") : `${nz(data.vehicle.gvw_tonnes)} t`}
                          </span>
                        </span>
                      ) : `#${data.vehicle_id}`}
                    </Row>
                    <Row label={t("trip.driver")}>
                      {data.driver ? (
                        <span className="flex flex-col items-end">
                          <span>{data.driver.name}</span>
                          {data.driver.phone ? <span className="text-xs tabular-nums text-ink-2">{data.driver.phone}</span> : null}
                        </span>
                      ) : t("common.notReported")}
                    </Row>
                  </dl>
                </PanelBody>
              </Panel>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
