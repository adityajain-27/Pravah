"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ShippingTruck01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { retryTripRoute } from "@/lib/api/dispatch";
import { listTrips } from "@/lib/api/logistics";
import { useFormat, useT } from "@/lib/i18n";
import type { Trip, TripStatus } from "@/lib/types/api";
import { routeState } from "./TripRouteResult";
import { ApiErrorState, Pager, TripStatusChip, useNotify, useResource } from "./shared";

const STATUSES: TripStatus[] = ["assigned", "in_transit", "delayed", "delivered"];
const LIMIT = 10;
const ALL = "all";

export function TripsTable({ canRetry, refreshKey }: { canRetry: boolean; refreshKey: number }) {
  const t = useT("logistics");
  const c = useT("common");
  const f = useFormat();
  const notify = useNotify();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>(ALL);
  const [retrying, setRetrying] = useState<number | null>(null);

  const fetcher = useCallback(
    () => (void refreshKey, listTrips({ page, limit: LIMIT, status: status === ALL ? undefined : (status as TripStatus) })),
    [page, status, refreshKey],
  );
  const res = useResource(fetcher);
  const rows = res.data?.data ?? [];
  const meta = res.data?.meta;

  async function retry(trip: Trip) {
    setRetrying(trip.trip_id);
    try {
      const next = await retryTripRoute(trip.trip_id);
      res.mutate((d) => (d ? { ...d, data: d.data.map((x) => (x.trip_id === next.trip_id ? { ...x, ...next } : x)) } : d));
      if (routeState(next) === "none") notify("warn", t("route.stillNone"));
      else notify("success", t("route.recovered"));
    } catch (e) {
      notify("danger", t("route.retryFailed"), e instanceof Error ? e.message : undefined);
    } finally {
      setRetrying(null);
    }
  }

  return (
    <section aria-labelledby="trips-h" className="flex flex-col gap-3">
      <h2 id="trips-h" className="font-display text-base font-semibold text-ink">{t("trips.title")}</h2>
      <div role="search" aria-label={t("filters.label")} className="max-w-xs">
        <Field label={t("filters.status")}>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`tripStatus.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {res.error && !res.data ? (
        <ApiErrorState error={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <div aria-busy="true" aria-label={c("states.loading")} className="flex flex-col gap-2">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-11 w-full" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<HugeiconsIcon icon={ShippingTruck01Icon} size={28} />}
          title={t("trips.empty")}
          body={t("trips.emptyBody")}
          action={status !== ALL ? <Button variant="secondary" onClick={() => setStatus(ALL)}>{c("actions.clear")}</Button> : null}
        />
      ) : (
        <>
          {res.error ? <ApiErrorState error={res.error} onRetry={res.reload} className="py-3" /> : null}
          <Table aria-label={t("trips.title")} aria-busy={res.loading || undefined} containerClassName="rounded-panel border border-line bg-surface">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("tripColumns.trip")}</TableHead>
                <TableHead>{t("tripColumns.journey")}</TableHead>
                <TableHead>{t("tripColumns.vehicle")}</TableHead>
                <TableHead>{t("tripColumns.status")}</TableHead>
                <TableHead>{t("tripColumns.route")}</TableHead>
                <TableHead><span className="sr-only">{t("columns.actions")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((trip) => {
                const rs = routeState(trip);
                return (
                  <TableRow key={trip.trip_id}>
                    <TableCell className="tabular-nums">#{trip.trip_id}</TableCell>
                    <TableCell>
                      {trip.origin_name || trip.destination_name
                        ? `${trip.origin_name ?? "?"} → ${trip.destination_name ?? "?"}`
                        : <span className="text-ink-3">{t("common.notReported")}</span>}
                      {trip.eta ? <span className="block text-xs text-ink-3">{t("route.eta")}: {f.time(trip.eta, { dateStyle: "short", timeStyle: "short" })}</span> : null}
                    </TableCell>
                    <TableCell>
                      {trip.vehicle?.reg_no ?? `#${trip.vehicle_id}`}
                      {trip.driver ? <span className="block text-xs text-ink-3">{trip.driver.name}</span> : null}
                    </TableCell>
                    <TableCell><TripStatusChip status={trip.status} /></TableCell>
                    <TableCell className="text-sm">
                      {rs === "path"
                        ? `${trip.distance_km !== null ? `${f.number(trip.distance_km, { maximumFractionDigits: 1 })} km` : t("route.computed")}`
                        : rs === "segments"
                          ? t("route.segmentsOnly")
                          : <span className="font-medium text-warn">{t("route.none")}</span>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button asChild variant="secondary" size="sm">
                          <Link href={`/trips/${trip.trip_id}`}>
                            {c("actions.viewDetails")}
                            <span className="sr-only"> #{trip.trip_id}</span>
                          </Link>
                        </Button>
                        {canRetry && !trip.planned_route_geom && trip.status !== "delivered" ? (
                          <Button variant="secondary" size="sm" loading={retrying === trip.trip_id} onClick={() => retry(trip)}>
                            {t("route.retry")}
                            <span className="sr-only"> #{trip.trip_id}</span>
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {meta ? <Pager page={meta.page} pages={meta.pages} total={meta.total} busy={res.loading} onPage={setPage} /> : null}
        </>
      )}
    </section>
  );
}
