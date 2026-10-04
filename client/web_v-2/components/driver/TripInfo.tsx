"use client";

import { useEffect, useState } from "react";
import { Panel, PanelBody } from "@/components/ui/panel";
import type { TripDetail } from "@/lib/api/logistics";
import { useFormat, useT } from "@/lib/i18n";
import type { LatLng, TripReroute, Vehicle } from "@/lib/types/api";

const coord = (p: LatLng | null) => (p ? `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}` : null);

function Place({ letter, label, name, point }: { letter: string; label: string; name: string | null; point: LatLng | null }) {
  const t = useT("driver");
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-on-ink">{letter}</span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-2">{label}</p>
        <p className="break-words text-lg font-semibold leading-snug text-ink">{name ?? coord(point) ?? t("info.unknown")}</p>
        {name && point ? <p className="text-xs tabular-nums text-ink-3">{coord(point)}</p> : null}
        {!name && point ? <p className="text-xs text-ink-3">{t("info.noName")}</p> : null}
      </div>
    </li>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
      <dt className="text-base text-ink-2">{label}</dt>
      <dd className="min-w-0 break-words text-end text-base font-semibold text-ink">{children}</dd>
    </div>
  );
}

export function TripInfo({ trip, vehicle, latestReroute }: { trip: TripDetail; vehicle: Vehicle | null; latestReroute: TripReroute | null }) {
  const t = useT("driver");
  const lg = useT("logistics");
  const f = useFormat();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const fmt = (iso: string) => f.time(iso, { dateStyle: "medium", timeStyle: "short" });
  const km = trip.current_distance_km ?? trip.distance_km;
  const delivered = trip.status === "delivered";
  const leftMin = trip.eta && !delivered ? Math.round((Date.parse(trip.eta) - now) / 60_000) : null;
  const dur = (min: number) => (min < 60 ? t("duration.m", { m: min }) : t("duration.hm", { h: Math.floor(min / 60), m: min % 60 }));
  const routeMin = latestReroute?.new_duration_s != null ? Math.round(latestReroute.new_duration_s / 60) : null;
  const shipment = trip.shipment as (NonNullable<TripDetail["shipment"]> & { quantity?: number | string | null }) | null | undefined;
  const veh = trip.vehicle ?? vehicle;

  return (
    <Panel>
      <PanelBody className="flex flex-col gap-4">
        <ol className="flex flex-col gap-3" aria-label={t("info.route")}>
          <Place letter="A" label={t("trip.from")} name={trip.origin_name} point={trip.origin} />
          <Place letter="B" label={t("trip.to")} name={trip.destination_name} point={trip.destination} />
        </ol>

        <dl className="flex flex-col gap-2 border-t border-line pt-3">
          {delivered ? (
            <Row label={t("info.arrived")}>{trip.actual_arrived_at ? fmt(trip.actual_arrived_at) : t("info.unknown")}</Row>
          ) : (
            <>
              <Row label={t("info.eta")}>{trip.eta ? fmt(trip.eta) : t("info.etaNone")}</Row>
              {trip.eta_p90 ? <Row label={t("info.latest")}>{fmt(trip.eta_p90)}</Row> : null}
              {leftMin !== null ? <Row label={t("info.left")}>{leftMin > 0 ? dur(leftMin) : t("info.due")}</Row> : null}
            </>
          )}
          {km !== null ? <Row label={t("info.distance")}>{`${f.number(km, { maximumFractionDigits: 1 })} km`}</Row> : null}
          {routeMin !== null ? <Row label={t("info.duration")}>{dur(routeMin)}</Row> : null}
        </dl>

        <dl className="flex flex-col gap-2 border-t border-line pt-3">
          <Row label={t("info.cargo")}>
            {shipment ? (
              <>
                {lg(`commodity.${shipment.commodity_type}`)}
                {shipment.quantity != null && shipment.quantity !== "" ? ` · ${t("info.qty", { qty: String(shipment.quantity) })}` : ""}
                {shipment.priority ? ` · ${lg(`priority.${shipment.priority}`)}` : ""}
              </>
            ) : (
              t("info.unknown")
            )}
          </Row>
          <Row label={t("info.vehicle")}>{veh ? veh.reg_no : t("info.unknown")}</Row>
        </dl>
      </PanelBody>
    </Panel>
  );
}
