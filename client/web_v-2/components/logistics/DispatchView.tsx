"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { assignTrip, fetchAvailableVehicles, fetchDrivers, fetchPendingShipments } from "@/lib/api/dispatch";
import { ApiError } from "@/lib/api/http";
import { useT } from "@/lib/i18n";
import type { Trip } from "@/lib/types/api";
import { TripRouteResult } from "./TripRouteResult";
import { TripsTable } from "./TripsTable";
import { TRIP_ASSIGN_ROLES, USER_LIST_ROLES } from "@/lib/roles";
import { ApiErrorState, coordText, nz, useNotify, useResource, useRole } from "./shared";

/** GET /users is admin/state_officer/district_officer only (user.routes.js). */

export function DispatchView() {
  const t = useT("logistics");
  const c = useT("common");
  const role = useRole();
  const notify = useNotify();
  const params = useSearchParams();
  const canAssign = !!role && TRIP_ASSIGN_ROLES.includes(role);
  const canListUsers = !!role && USER_LIST_ROLES.includes(role);

  const [shipmentId, setShipmentId] = useState<string>(params.get("shipment") ?? "");
  const [vehicleId, setVehicleId] = useState("");
  const [driverOverride, setDriverOverride] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [result, setResult] = useState<Trip | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  const shipmentsFetcher = useCallback(() => (canAssign ? fetchPendingShipments() : Promise.resolve([])), [canAssign]);
  const vehiclesFetcher = useCallback(() => (canAssign ? fetchAvailableVehicles() : Promise.resolve([])), [canAssign]);
  // Logistician cannot list users: skip the call instead of showing a 403 and use the vehicle's attached driver.
  const driversFetcher = useCallback(() => (canListUsers ? fetchDrivers() : Promise.resolve([])), [canListUsers]);
  const shipments = useResource(shipmentsFetcher);
  const vehicles = useResource(vehiclesFetcher);
  const drivers = useResource(driversFetcher);
  const driversDenied = drivers.error instanceof ApiError && drivers.error.status === 403;

  const vehicle = vehicles.data?.find((v) => String(v.vehicle_id) === vehicleId) ?? null;
  const attached = vehicle?.current_driver ?? null;
  const usePicker = canListUsers && !driversDenied && (drivers.data?.length ?? 0) > 0;

  // The picker defaults to the driver attached to the chosen vehicle; picking overrides it until the vehicle changes.
  const driverId = driverOverride ?? attached?.user_id ?? "";
  const effectiveDriverId = usePicker ? driverId : (attached?.user_id ?? "");
  const driverName = usePicker
    ? (drivers.data?.find((d) => d.user_id === driverId)?.name ?? null)
    : (attached?.name ?? null);

  const shipment = shipments.data?.find((s) => String(s.shipment_id) === shipmentId) ?? null;
  const missing = {
    shipment: !shipmentId,
    vehicle: !vehicleId,
    driver: !!vehicleId && !effectiveDriverId,
  };

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setShowErrors(true);
    setSubmitError(null);
    if (missing.shipment || missing.vehicle || !effectiveDriverId) return;
    setBusy(true);
    try {
      const trip = await assignTrip({ shipment_id: Number(shipmentId), vehicle_id: Number(vehicleId), driver_id: effectiveDriverId });
      setResult(trip);
      notify("success", t("dispatch.assigned", { id: trip.trip_id }));
      // The pending shipment and available vehicle are now taken: drop them from the pickers at once, then confirm with the server.
      shipments.mutate((d) => (d ? d.filter((s) => String(s.shipment_id) !== shipmentId) : d));
      vehicles.mutate((d) => (d ? d.filter((v) => String(v.vehicle_id) !== vehicleId) : d));
      setShipmentId("");
      setVehicleId("");
      setDriverOverride(null);
      setShowErrors(false);
      setRefreshKey((k) => k + 1);
      shipments.reload();
      vehicles.reload();
    } catch (e) {
      setSubmitError(e);
      if (e instanceof ApiError && e.status === 409) {
        shipments.reload();
        vehicles.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  const pickersLoading = canAssign && (!shipments.data || !vehicles.data) && !shipments.error && !vehicles.error;
  const noShipments = canAssign && shipments.data?.length === 0;
  const noVehicles = canAssign && vehicles.data?.length === 0;
  const vh = vehicle ? nz(vehicle.height_m) : null;
  const vw = vehicle ? nz(vehicle.gvw_tonnes) : null;
  const vehicleNote = vehicle
    ? `${t("fleetColumns.height")}: ${vh === null ? t("common.notSet") : `${vh} m`} · ${t("fleetColumns.weight")}: ${vw === null ? t("common.notSet") : `${vw} t`}`
    : null;

  return (
    <>
      <PageHeader title={t("dispatch.title")} description={t("dispatch.description")} />
      <div className="flex flex-col gap-6 p-4 lg:p-6">
        {!canAssign ? (
          <p role="note" className="rounded-panel border border-line bg-sunken px-3 py-2 text-sm text-ink-2">{t("dispatch.viewOnly")}</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel rail header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("dispatch.assignTitle")}</h2></PanelHeader>}>
              <PanelBody>
                {shipments.error && !shipments.data ? (
                  <ApiErrorState error={shipments.error} onRetry={shipments.reload} className="py-4" />
                ) : vehicles.error && !vehicles.data ? (
                  <ApiErrorState error={vehicles.error} onRetry={vehicles.reload} className="py-4" />
                ) : pickersLoading ? (
                  <div aria-busy="true" aria-label={c("states.loading")} className="flex flex-col gap-3">
                    <Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" />
                  </div>
                ) : noShipments ? (
                  <EmptyState title={t("dispatch.noShipments")} body={t("dispatch.noShipmentsBody")} action={<Button asChild><Link href="/shipments">{t("dispatch.goShipments")}</Link></Button>} />
                ) : noVehicles ? (
                  <EmptyState title={t("dispatch.noVehicles")} body={t("dispatch.noVehiclesBody")} action={<Button asChild variant="secondary"><Link href="/fleet">{t("dispatch.goFleet")}</Link></Button>} />
                ) : (
                  <form onSubmit={submit} noValidate className="flex flex-col gap-4">
                    <Field label={t("dispatch.shipment")} required requiredIndicator="*" error={showErrors && missing.shipment ? t("dispatch.pickShipment") : undefined}>
                      <Select value={shipmentId} onValueChange={setShipmentId}>
                        <SelectTrigger><SelectValue placeholder={t("form.choose")} /></SelectTrigger>
                        <SelectContent>
                          {(shipments.data ?? []).map((s) => (
                            <SelectItem key={s.shipment_id} value={String(s.shipment_id)}>
                              #{s.shipment_id} {t(`commodity.${s.commodity_type}`)}{s.priority ? ` (${t(`priority.${s.priority}`)})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    {shipment ? (
                      <p className="-mt-2 text-xs tabular-nums text-ink-3">
                        {t("columns.from")}: {coordText(shipment.origin)} {"→"} {t("columns.to")}: {coordText(shipment.dest)}
                      </p>
                    ) : null}
                    <Field label={t("dispatch.vehicle")} required requiredIndicator="*" hint={vehicleNote ?? undefined} error={showErrors && missing.vehicle ? t("dispatch.pickVehicle") : undefined}>
                      <Select value={vehicleId} onValueChange={(v) => { setVehicleId(v); setDriverOverride(null); }}>
                        <SelectTrigger><SelectValue placeholder={t("form.choose")} /></SelectTrigger>
                        <SelectContent>
                          {(vehicles.data ?? []).map((v) => (
                            <SelectItem key={v.vehicle_id} value={String(v.vehicle_id)}>{v.reg_no} ({t(`vehicleType.${v.type}`)})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>

                    {usePicker ? (
                      <Field label={t("dispatch.driver")} required requiredIndicator="*" error={showErrors && missing.driver ? t("dispatch.pickDriver") : undefined}>
                        <Select value={driverId} onValueChange={setDriverOverride}>
                          <SelectTrigger><SelectValue placeholder={t("form.choose")} /></SelectTrigger>
                          <SelectContent>
                            {(drivers.data ?? []).map((d) => <SelectItem key={d.user_id} value={d.user_id}>{d.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Field>
                    ) : (
                      <div className="flex flex-col gap-1" aria-live="polite">
                        <p className="text-sm font-medium text-ink">{t("dispatch.driver")}</p>
                        {!vehicle ? (
                          <p className="text-sm text-ink-3">{t("dispatch.driverAfterVehicle")}</p>
                        ) : attached ? (
                          <p className="text-sm text-ink">{t("dispatch.driverUsed", { name: attached.name })}</p>
                        ) : (
                          <p role="alert" className="text-sm font-medium text-danger">{t("dispatch.driverNone", { reg: vehicle.reg_no })}</p>
                        )}
                        <p className="text-xs text-ink-3">{canListUsers ? t("dispatch.driverNoList") : t("dispatch.driverFallbackWhy")}</p>
                      </div>
                    )}
                    {usePicker && driverName ? <p className="-mt-2 text-xs text-ink-3">{t("dispatch.driverUsed", { name: driverName })}</p> : null}

                    {submitError ? <ApiErrorState error={submitError} className="py-2" titleKey="dispatch.failed" /> : null}
                    <div>
                      <Button type="submit" loading={busy}>{t("dispatch.submit")}</Button>
                    </div>
                  </form>
                )}
              </PanelBody>
            </Panel>

            <Panel rail header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("dispatch.resultTitle")}</h2></PanelHeader>}>
              <PanelBody>
                {result ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-sm text-ink-2">
                      {t("dispatch.resultTrip", { id: result.trip_id })}{" "}
                      <Link href={`/trips/${result.trip_id}`} className="font-medium text-ink underline decoration-brand underline-offset-4">{c("actions.viewDetails")}</Link>
                    </p>
                    <TripRouteResult trip={result} canRetry={canAssign} onUpdated={(next) => { setResult(next); setRefreshKey((k) => k + 1); }} />
                  </div>
                ) : (
                  <EmptyState title={t("dispatch.resultEmpty")} body={t("dispatch.resultEmptyBody")} />
                )}
              </PanelBody>
            </Panel>
          </div>
        )}
        <TripsTable canRetry={canAssign} refreshKey={refreshKey} />
      </div>
    </>
  );
}
