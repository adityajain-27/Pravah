"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, Cancel01Icon, RouteIcon } from "@hugeicons/core-free-icons";
import { ApiErrorState } from "@/components/logistics/shared";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { lineCoords } from "@/lib/types/api";
import { AlertsStrip } from "./AlertsStrip";
import { LocationShare } from "./LocationShare";
import { RerouteBanner } from "./RerouteBanner";
import { StatusCard } from "./StatusCard";
import { TripInfo } from "./TripInfo";
import { useDriverTrip } from "./useDriverTrip";
import { useLocationSharing } from "./useLocationSharing";

const TripMap = dynamic(() => import("./TripMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[45vh] min-h-72 w-full" />,
});

function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-4">
      <Skeleton className="h-80 w-full" />
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-[45vh] min-h-72 w-full" />
    </div>
  );
}

export function MyTripView() {
  const t = useT("driver");
  const c = useT("common");
  const d = useDriverTrip();
  const { trip, status } = d;
  const active = !!trip && status !== "delivered";
  const share = useLocationSharing({ vehicleId: d.vehicle?.vehicle_id ?? null, tripId: trip?.trip_id ?? null, active });

  const routeMissing = !!trip && !lineCoords(trip.planned_route_geom) && !lineCoords(trip.current_route_geom);
  const latest = d.reroutes[0] ?? null;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        {d.notice ? (
          <div role="alert" className="flex items-start gap-3 rounded-panel border-2 border-ink bg-sunken p-3">
            <HugeiconsIcon icon={Alert02Icon} size={22} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p className="min-w-0 flex-1 break-words text-base text-ink">{d.notice}</p>
            <Button variant="ghost" iconOnly aria-label={c("actions.close")} className="min-h-11 min-w-11" onClick={d.dismissNotice}>
              <HugeiconsIcon icon={Cancel01Icon} size={20} aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {d.load.status === "loading" ? (
          <LoadingSkeleton label={c("states.loading")} />
        ) : d.load.status === "error" ? (
          <ApiErrorState error={d.load.error} onRetry={() => void d.refetch()} />
        ) : !trip || !status ? (
          <EmptyState
            title={t("empty.title")}
            body={t("empty.body")}
            action={
              <Button size="lg" variant="secondary" className="min-h-12" onClick={() => void d.refetch()}>
                {c("actions.refresh")}
              </Button>
            }
          />
        ) : (
          <>
            {d.refreshError ? <p role="status" className="text-sm text-ink-2">{t("stale")}</p> : null}
            <StatusCard tripId={trip.trip_id} status={status} sending={d.sending} queuedAt={d.pending?.queuedAt ?? null} onChange={(s) => void d.changeStatus(s)} />
            {status !== "delivered" ? <RerouteBanner reroute={latest} /> : null}
            <TripInfo trip={trip} vehicle={d.vehicle} latestReroute={latest} />

            {routeMissing ? (
              <section aria-labelledby="route-missing" className="flex items-start gap-3 rounded-panel border-2 border-dashed border-ink bg-sunken p-3">
                <HugeiconsIcon icon={RouteIcon} size={26} aria-hidden="true" className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <h2 id="route-missing" className="font-display text-lg font-semibold text-ink">{t("route.missingTitle")}</h2>
                  <p className="break-words text-base text-ink-2">{t("route.missingBody")}</p>
                  <Button size="lg" variant="secondary" className="mt-2 min-h-12" onClick={() => void d.refetch()}>
                    {t("route.check")}
                  </Button>
                </div>
              </section>
            ) : null}

            <TripMap trip={trip} reroutes={d.reroutes} />
            <AlertsStrip tripId={trip.trip_id} />
            <LocationShare share={share} />
            <Button asChild variant="link" className="self-start">
              <Link href={`/trips/${trip.trip_id}`} className="inline-flex min-h-11 items-center">{t("details")}</Link>
            </Button>
          </>
        )}
      </div>
    </>
  );
}
