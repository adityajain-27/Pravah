"use client";

import { useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { MapCanvas, RerouteOverlay } from "@/components/map";
import { Button } from "@/components/ui/button";
import { retryTripRoute } from "@/lib/api/dispatch";
import { useFormat, useT } from "@/lib/i18n";
import { lineCoords, type Trip } from "@/lib/types/api";
import { PointPin } from "./MapParts";
import { ApiErrorState, useNotify } from "./shared";

export type RouteState = "path" | "segments" | "none";

/** The trip API does not report the engine. A drawable LineString only comes from router/ (osrm); pgRouting persists segment ids only. */
export function routeState(trip: Pick<Trip, "planned_route_geom" | "planned_segment_ids">): RouteState {
  if (lineCoords(trip.planned_route_geom)) return "path";
  if (trip.planned_segment_ids && trip.planned_segment_ids.length > 0) return "segments";
  return "none";
}

export function TripRouteResult({
  trip,
  canRetry,
  onUpdated,
  showMap = true,
}: {
  trip: Trip;
  canRetry: boolean;
  onUpdated: (t: Trip) => void;
  showMap?: boolean;
}) {
  const t = useT("logistics");
  const f = useFormat();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const state = routeState(trip);
  const path = useMemo(() => lineCoords(trip.planned_route_geom), [trip.planned_route_geom]);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      const next = await retryTripRoute(trip.trip_id);
      onUpdated(next);
      if (routeState(next) === "none") notify("warn", t("route.stillNone"));
      else notify("success", t("route.recovered"));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }


  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className="flex items-start gap-2">
        <HugeiconsIcon
          icon={state === "none" ? Alert02Icon : CheckmarkCircle02Icon}
          size={20}
          aria-hidden="true"
          className={state === "none" ? "mt-0.5 shrink-0 text-warn" : "mt-0.5 shrink-0 text-sev-open-fg"}
        />
        <div className="min-w-0">
          <p className="font-display text-base font-semibold text-ink">
            {state === "path" ? t("route.computed") : state === "segments" ? t("route.segmentsOnly") : t("route.none")}
          </p>
          <p className="text-sm text-ink-2">
            {state === "path" ? t("route.computedBody") : state === "segments" ? t("route.segmentsOnlyBody") : t("route.noneBody")}
          </p>
        </div>
      </div>

      {state !== "none" ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-ink-3">{t("route.engine")}</dt>
            <dd>{state === "path" ? t("route.engineOsrm") : t("route.enginePg")}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">{t("route.distance")}</dt>
            <dd className="tabular-nums">{trip.distance_km !== null ? `${f.number(trip.distance_km, { maximumFractionDigits: 1 })} km` : t("common.notReported")}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">{t("route.eta")}</dt>
            <dd className="tabular-nums">{trip.eta ? f.time(trip.eta, { dateStyle: "short", timeStyle: "short" }) : t("common.notReported")}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">{t("route.etaP90")}</dt>
            <dd className="tabular-nums">{trip.eta_p90 ? f.time(trip.eta_p90, { dateStyle: "short", timeStyle: "short" }) : t("common.notReported")}</dd>
          </div>
        </dl>
      ) : null}

      {showMap && path ? (
        <div className="h-56 overflow-hidden rounded-panel border border-line">
          <MapCanvas>
            <RerouteOverlay newPath={path} fit />
            {trip.origin ? <PointPin position={[trip.origin.lat, trip.origin.lng]} letter="A" label={trip.origin_name ?? t("trip.origin")} /> : null}
            {trip.destination ? <PointPin position={[trip.destination.lat, trip.destination.lng]} letter="B" label={trip.destination_name ?? t("trip.destination")} /> : null}
          </MapCanvas>
        </div>
      ) : null}

      {state !== "path" && canRetry ? (
        <div>
          <Button variant="secondary" loading={busy} onClick={retry}>{t("route.retry")}</Button>
        </div>
      ) : null}
      {error ? <ApiErrorState error={error} onRetry={retry} className="py-3" titleKey="route.retryFailed" /> : null}
    </div>
  );
}

