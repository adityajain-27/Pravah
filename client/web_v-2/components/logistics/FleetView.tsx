"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, TruckIcon } from "@hugeicons/core-free-icons";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listTrips, listVehicles, setVehicleStatus } from "@/lib/api/logistics";
import { useT } from "@/lib/i18n";
import type { Vehicle, VehicleStatus, VehicleType } from "@/lib/types/api";
import { NewVehicleSheet, VEHICLE_TYPES } from "./NewVehicleSheet";
import { ApiErrorState, FLEET_MANAGER_ROLES, nz, Pager, useNotify, useResource, useRole, VehicleStatusChip } from "./shared";

const FleetMap = dynamic(() => import("./FleetMap").then((m) => m.FleetMap), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full md:h-80" />,
});

const STATUSES: VehicleStatus[] = ["available", "on_trip", "maintenance", "offline"];
const LIMIT = 15;
const ALL = "all";

function Constraint({ value, unit }: { value: string | number | null | undefined; unit: string }) {
  const t = useT("logistics");
  const n = nz(value);
  return n === null ? <span className="text-ink-3">{t("common.notSet")}</span> : <span className="tabular-nums">{n} {unit}</span>;
}

export function FleetView() {
  const t = useT("logistics");
  const c = useT("common");
  const role = useRole();
  const canManage = !!role && FLEET_MANAGER_ROLES.includes(role);
  const notify = useNotify();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>(ALL);
  const [type, setType] = useState<string>(ALL);
  const [sheet, setSheet] = useState(false);

  const fetcher = useCallback(
    () =>
      listVehicles({
        page,
        limit: LIMIT,
        status: status === ALL ? undefined : (status as VehicleStatus),
        type: type === ALL ? undefined : (type as VehicleType),
      }),
    [page, status, type],
  );
  const res = useResource(fetcher);
  const tripsFetcher = useCallback(() => listTrips({ page: 1, limit: 100 }), []);
  const tripsRes = useResource(tripsFetcher);

  const activeTrips = useMemo(() => (tripsRes.data?.data ?? []).filter((x) => x.status !== "delivered"), [tripsRes.data]);
  const liveTrips = useMemo(() => activeTrips.filter((x) => x.status === "in_transit" || x.status === "delayed"), [activeTrips]);
  const tripByVehicle = useMemo(() => new Map(activeTrips.map((x) => [x.vehicle_id, x.trip_id])), [activeTrips]);

  const rows = res.data?.data ?? [];
  const meta = res.data?.meta;
  const filtered = status !== ALL || type !== ALL;

  async function changeStatus(v: Vehicle, next: VehicleStatus) {
    if (next === v.status) return;
    const previous = res.data;
    res.mutate((d) => (d ? { ...d, data: d.data.map((x) => (x.vehicle_id === v.vehicle_id ? { ...x, status: next } : x)) } : d));
    try {
      await setVehicleStatus(v.vehicle_id, next);
      notify("success", t("fleet.statusChanged", { reg: v.reg_no, status: t(`vehicleStatus.${next}`) }));
    } catch (e) {
      res.mutate(() => previous);
      notify("danger", t("fleet.statusFailed", { reg: v.reg_no }), e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <>
      <PageHeader
        title={t("fleet.title")}
        description={t("fleet.description")}
        actions={
          canManage ? (
            <Button onClick={() => setSheet(true)}>
              <HugeiconsIcon icon={Add01Icon} size={16} aria-hidden="true" />
              {t("fleet.new")}
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-6 p-4 lg:p-6">
        <section aria-labelledby="fleet-live" className="flex flex-col gap-2">
          <h2 id="fleet-live" className="font-display text-base font-semibold text-ink">{t("fleet.liveTitle")}</h2>
          {tripsRes.error && !tripsRes.data ? (
            <ApiErrorState error={tripsRes.error} onRetry={tripsRes.reload} className="py-4" />
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <FleetMap trips={liveTrips} />
              <div>
                <h3 className="mb-1 text-sm font-medium text-ink-2">{t("fleet.liveList", { count: liveTrips.length })}</h3>
                {!tripsRes.data ? (
                  <Skeleton className="h-24 w-full" />
                ) : liveTrips.length === 0 ? (
                  <p className="text-sm text-ink-2">{t("fleet.liveEmpty")}</p>
                ) : (
                  <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                    {liveTrips.map((trip) => (
                      <li key={trip.trip_id}>
                        <Link
                          href={`/trips/${trip.trip_id}`}
                          className="flex min-h-10 flex-wrap items-center justify-between gap-x-2 rounded-control border border-line px-3 py-1.5 text-sm hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
                        >
                          <span className="min-w-0 break-words font-medium">{trip.vehicle?.reg_no ?? `#${trip.vehicle_id}`}</span>
                          <span className="text-xs text-ink-2">{t("fleet.openTrip", { id: trip.trip_id })}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="fleet-all" className="flex flex-col gap-3">
          <h2 id="fleet-all" className="font-display text-base font-semibold text-ink">{t("fleet.allTitle")}</h2>
          <div role="search" aria-label={t("filters.label")} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <Field label={t("filters.status")}>
              <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`vehicleStatus.${s}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("filters.type")}>
              <Select value={type} onValueChange={(v) => { setType(v); setPage(1); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
                  {VEHICLE_TYPES.map((s) => <SelectItem key={s} value={s}>{t(`vehicleType.${s}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {res.error && !res.data ? (
            <ApiErrorState error={res.error} onRetry={res.reload} />
          ) : !res.data ? (
            <div aria-busy="true" aria-label={c("states.loading")} className="flex flex-col gap-2">
              {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-11 w-full" />)}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={TruckIcon} size={28} />}
              title={filtered ? t("fleet.emptyFiltered") : t("fleet.empty")}
              body={filtered ? t("fleet.emptyFilteredBody") : t("fleet.emptyBody")}
              action={
                filtered ? (
                  <Button variant="secondary" onClick={() => { setStatus(ALL); setType(ALL); setPage(1); }}>{c("actions.clear")}</Button>
                ) : canManage ? (
                  <Button onClick={() => setSheet(true)}>{t("fleet.new")}</Button>
                ) : null
              }
            />
          ) : (
            <>
              {res.error ? <ApiErrorState error={res.error} onRetry={res.reload} className="py-3" /> : null}
              <Table aria-label={t("fleet.allTitle")} aria-busy={res.loading || undefined} containerClassName="rounded-panel border border-line bg-surface">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("fleetColumns.reg")}</TableHead>
                    <TableHead>{t("fleetColumns.type")}</TableHead>
                    <TableHead>{t("fleetColumns.status")}</TableHead>
                    <TableHead>{t("fleetColumns.driver")}</TableHead>
                    <TableHead>{t("fleetColumns.height")}</TableHead>
                    <TableHead>{t("fleetColumns.weight")}</TableHead>
                    <TableHead>{t("fleetColumns.width")}</TableHead>
                    <TableHead><span className="sr-only">{t("columns.actions")}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((v) => {
                    const tripId = tripByVehicle.get(v.vehicle_id);
                    return (
                      <TableRow key={v.vehicle_id}>
                        <TableCell className="font-medium">{v.reg_no}</TableCell>
                        <TableCell>{t(`vehicleType.${v.type}`)}</TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1.5">
                            <VehicleStatusChip status={v.status} />
                            {canManage ? (
                              <Select value={v.status} onValueChange={(s) => changeStatus(v, s as VehicleStatus)}>
                                <SelectTrigger size="sm" aria-label={t("fleet.changeStatus", { reg: v.reg_no })}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`vehicleStatus.${s}`)}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>{v.current_driver?.name ?? <span className="text-ink-3">{t("fleet.noDriver")}</span>}</TableCell>
                        <TableCell><Constraint value={v.height_m} unit="m" /></TableCell>
                        <TableCell><Constraint value={v.gvw_tonnes} unit="t" /></TableCell>
                        <TableCell><Constraint value={v.width_m} unit="m" /></TableCell>
                        <TableCell>
                          {tripId !== undefined ? (
                            <Button asChild variant="secondary" size="sm">
                              <Link href={`/trips/${tripId}`}>
                                {t("fleet.viewTrip")}
                                <span className="sr-only"> {v.reg_no}</span>
                              </Link>
                            </Button>
                          ) : null}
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
      </div>
      {canManage ? <NewVehicleSheet open={sheet} onOpenChange={setSheet} onCreated={() => { setPage(1); res.reload(); }} /> : null}
    </>
  );
}
