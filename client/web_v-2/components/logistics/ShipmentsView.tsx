"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Package01Icon } from "@hugeicons/core-free-icons";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cancelShipment, listShipments } from "@/lib/api/logistics";
import { useT } from "@/lib/i18n";
import type { CommodityType, RoutePriority, Shipment, ShipmentStatus } from "@/lib/types/api";
import { NewShipmentSheet } from "./NewShipmentSheet";
import {
  ApiErrorState,
  COMMODITIES,
  coordText,
  DISPATCH_ROLES,
  PRIORITIES,
  Pager,
  ShipmentStatusChip,
  useNotify,
  useResource,
  useRole,
} from "./shared";

const STATUSES: ShipmentStatus[] = ["pending", "assigned", "in_transit", "delivered", "cancelled"];
const LIMIT = 15;
const ALL = "all";

export function ShipmentsView() {
  const t = useT("logistics");
  const c = useT("common");
  const role = useRole();
  const canManage = !!role && DISPATCH_ROLES.includes(role);
  const notify = useNotify();

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>(ALL);
  const [commodity, setCommodity] = useState<string>(ALL);
  const [priority, setPriority] = useState<string>(ALL);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirm, setConfirm] = useState<Shipment | null>(null);
  const [cancelling, setCancelling] = useState<number | null>(null);

  const fetcher = useCallback(
    () =>
      listShipments({
        page,
        limit: LIMIT,
        status: status === ALL ? undefined : (status as ShipmentStatus),
        commodity_type: commodity === ALL ? undefined : (commodity as CommodityType),
        priority: priority === ALL ? undefined : (priority as RoutePriority),
      }),
    [page, status, commodity, priority],
  );
  const res = useResource(fetcher);
  const rows = res.data?.data ?? [];
  const meta = res.data?.meta;
  const filtered = status !== ALL || commodity !== ALL || priority !== ALL;

  const resetFilters = () => {
    setStatus(ALL);
    setCommodity(ALL);
    setPriority(ALL);
    setPage(1);
  };
  const onFilter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };

  const headers = useMemo(() => ["id", "commodity", "priority", "quantity", "route", "status", "actions"], []);

  async function doCancel(s: Shipment) {
    setConfirm(null);
    setCancelling(s.shipment_id);
    const previous = res.data;
    // Optimistic: flip to cancelled immediately, roll back if the API refuses.
    res.mutate((d) =>
      d ? { ...d, data: d.data.map((x) => (x.shipment_id === s.shipment_id ? { ...x, status: "cancelled" as const } : x)) } : d,
    );
    try {
      await cancelShipment(s.shipment_id);
      notify("success", t("cancel.done", { id: s.shipment_id }));
    } catch (e) {
      res.mutate(() => previous);
      notify("danger", t("cancel.failed", { id: s.shipment_id }), e instanceof Error ? e.message : undefined);
    } finally {
      setCancelling(null);
    }
  }

  return (
    <>
      <PageHeader
        title={t("shipments.title")}
        description={t("shipments.description")}
        actions={
          canManage ? (
            <Button onClick={() => setSheetOpen(true)}>
              <HugeiconsIcon icon={Add01Icon} size={16} aria-hidden="true" />
              {t("shipments.new")}
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-4 p-4 lg:p-6">
        <div role="search" aria-label={t("filters.label")} className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:max-w-3xl">
          <Field label={t("filters.status")}>
            <Select value={status} onValueChange={onFilter(setStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
                {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`shipmentStatus.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("filters.commodity")}>
            <Select value={commodity} onValueChange={onFilter(setCommodity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
                {COMMODITIES.map((s) => <SelectItem key={s} value={s}>{t(`commodity.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("filters.priority")}>
            <Select value={priority} onValueChange={onFilter(setPriority)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("filters.all")}</SelectItem>
                {PRIORITIES.map((s) => <SelectItem key={s} value={s}>{t(`priority.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>

        {res.error && !res.data ? (
          <ApiErrorState error={res.error} onRetry={res.reload} />
        ) : !res.data ? (
          <div aria-busy="true" aria-label={c("states.loading")} className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11 w-full" />)}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<HugeiconsIcon icon={Package01Icon} size={28} />}
            title={filtered ? t("shipments.emptyFiltered") : t("shipments.empty")}
            body={filtered ? t("shipments.emptyFilteredBody") : t("shipments.emptyBody")}
            action={
              filtered ? (
                <Button variant="secondary" onClick={resetFilters}>{c("actions.clear")}</Button>
              ) : canManage ? (
                <Button onClick={() => setSheetOpen(true)}>{t("shipments.new")}</Button>
              ) : null
            }
          />
        ) : (
          <>
            {res.error ? <ApiErrorState error={res.error} onRetry={res.reload} className="py-3" /> : null}
            <Table aria-label={t("shipments.title")} aria-busy={res.loading || undefined} containerClassName="rounded-panel border border-line bg-surface">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {headers.map((h) => (
                    <TableHead key={h} numeric={h === "quantity"}>
                      {h === "actions" ? <span className="sr-only">{t("columns.actions")}</span> : t(`columns.${h}`)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => {
                  const open = s.status === "pending" || s.status === "assigned" || s.status === "in_transit";
                  return (
                    <TableRow key={s.shipment_id}>
                      <TableCell className="tabular-nums">#{s.shipment_id}</TableCell>
                      <TableCell>{t(`commodity.${s.commodity_type}`)}</TableCell>
                      <TableCell>{s.priority ? t(`priority.${s.priority}`) : <span className="text-ink-3">{t("common.notSet")}</span>}</TableCell>
                      <TableCell numeric>{s.quantity ?? <span className="text-ink-3">{t("common.notSet")}</span>}</TableCell>
                      <TableCell className="text-xs tabular-nums text-ink-2">
                        <span className="block">{t("columns.from")}: {coordText(s.origin)}</span>
                        <span className="block">{t("columns.to")}: {coordText(s.dest)}</span>
                      </TableCell>
                      <TableCell><ShipmentStatusChip status={s.status} /></TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          {canManage && s.status === "pending" ? (
                            <Button asChild variant="secondary" size="sm">
                              <Link href={`/dispatch?shipment=${s.shipment_id}`}>
                                {t("shipments.assign")}
                                <span className="sr-only"> #{s.shipment_id}</span>
                              </Link>
                            </Button>
                          ) : null}
                          {canManage && open ? (
                            <Button variant="ghost" size="sm" loading={cancelling === s.shipment_id} onClick={() => setConfirm(s)}>
                              {t("cancel.action")}
                              <span className="sr-only"> #{s.shipment_id}</span>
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
      </div>

      {canManage ? (
        <NewShipmentSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          onCreated={() => {
            setPage(1);
            res.reload();
          }}
        />
      ) : null}

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent closeLabel={c("actions.close")}>
          <DialogHeader>
            <DialogTitle>{t("cancel.title", { id: confirm?.shipment_id ?? "" })}</DialogTitle>
            <DialogDescription>
              {confirm?.status === "in_transit" ? t("cancel.bodyInTransit") : t("cancel.body")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(null)}>{t("cancel.keep")}</Button>
            <Button variant="danger" onClick={() => confirm && doCancel(confirm)}>{t("cancel.confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
