"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { FlyToTarget, MapCanvas, MapLegend } from "@/components/map";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAnnounce } from "@/components/ui/live-region";
import {
  checkRouteForVehicle,
  fetchRouteAlternatives,
  listVehicles,
  RouterError,
  type RouterRoute,
  type VehicleRouteCheck,
} from "@/lib/api/logistics";
import { useFormat, useT } from "@/lib/i18n";
import { lonLatToLatLng } from "@/lib/geo";
import { useMapFocusStore } from "@/store/mapFocusStore";
import { findFlaggedOnRoute, MATCH_M, type FlagResult } from "./flagged";
import { AltLines, ClickToPick, FitPath, FlaggedLines, PointPin } from "./MapParts";
import { ApiErrorState, errorKind, fmtDuration, inNer, isAbort, nz, PlacePicker, StateChip, useResource, type Picked } from "./shared";
import { cn } from "@/lib/utils";
import { Alert02Icon, CheckmarkCircle02Icon, AlertDiamondIcon, Clock01Icon } from "@hugeicons/core-free-icons";

type Run =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "done"; routes: RouterRoute[]; key: string }
  | { phase: "error"; error: unknown };

type Check = { phase: "idle" } | { phase: "loading" } | { phase: "done"; data: VehicleRouteCheck } | { phase: "error"; error: unknown };
type Flags = { key: string; result?: FlagResult; error?: unknown };

const RISK_ICON = { HIGH: Alert02Icon, MEDIUM: AlertDiamondIcon, LOW: CheckmarkCircle02Icon, UNKNOWN: Clock01Icon } as const;
const RISK_TONE = { HIGH: "danger", MEDIUM: "warn", LOW: "ok", UNKNOWN: "neutral" } as const;
const NONE = "none";

export function RoutesView() {
  const t = useT("logistics");
  const c = useT("common");
  const f = useFormat();
  const announce = useAnnounce();
  const focus = useMapFocusStore((s) => s.target);
  const clearFocus = useMapFocusStore((s) => s.clear);

  const [origin, setOrigin] = useState<Picked | null>(null);
  const [dest, setDest] = useState<Picked | null>(null);
  const [vehicleId, setVehicleId] = useState(NONE);
  const [pick, setPick] = useState<"origin" | "dest" | null>(null);
  const [errors, setErrors] = useState<{ origin?: string; dest?: string }>({});
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const [check, setCheck] = useState<Check>({ phase: "idle" });
  const [selected, setSelected] = useState(0);
  const [flags, setFlags] = useState<Flags | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const runSeq = useRef(0);

  const vehiclesFetcher = useCallback(() => listVehicles({ page: 1, limit: 100 }), []);
  const vehicles = useResource(vehiclesFetcher);
  const vehicle = vehicles.data?.data.find((v) => String(v.vehicle_id) === vehicleId) ?? null;

  useEffect(() => {
    if (!focus) return;
    const id = setTimeout(clearFocus, 2000);
    return () => clearTimeout(id);
  }, [focus, clearFocus]);

  useEffect(() => {
    if (run.phase !== "loading") return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [run.phase]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const routes = useMemo(() => (run.phase === "done" ? run.routes : []), [run]);
  const paths = useMemo(() => routes.map((r, id) => ({ id, path: r.geometry.coordinates.map((p) => lonLatToLatLng(p)) })), [routes]);
  const currentPath = paths[selected]?.path ?? null;
  const flagKey = run.phase === "done" ? `${run.key}#${selected}` : "";

  // Flagged segments for the chosen alternative.
  useEffect(() => {
    if (!currentPath || !flagKey) return;
    const ctl = new AbortController();
    findFlaggedOnRoute(currentPath, ctl.signal).then(
      (result) => setFlags({ key: flagKey, result }),
      (error: unknown) => {
        if (!isAbort(error)) setFlags({ key: flagKey, error });
      },
    );
    return () => ctl.abort();
  }, [currentPath, flagKey]);
  const flagState = flags?.key === flagKey ? flags : null;

  function search() {
    const e: typeof errors = {};
    if (!origin) e.origin = t("form.originRequired");
    else if (!inNer(origin.lat, origin.lng)) e.origin = t("form.outsideNer");
    if (!dest) e.dest = t("form.destRequired");
    else if (!inNer(dest.lat, dest.lng)) e.dest = t("form.outsideNer");
    else if (origin && origin.lat === dest.lat && origin.lng === dest.lng) e.dest = t("form.sameAsOrigin");
    setErrors(e);
    if (Object.keys(e).length || !origin || !dest) return;

    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setElapsed(0);
    setSelected(0);
    setFlags(null);
    setRun({ phase: "loading" });
    announce(t("planner.searching"));
    const key = `${origin.lat},${origin.lng}>${dest.lat},${dest.lng}@${++runSeq.current}`;

    fetchRouteAlternatives(origin, dest, ctl.signal).then(
      (rs) => {
        if (ctl.signal.aborted) return;
        if (rs.length === 0) {
          setRun({ phase: "error", error: new RouterError(404, "no routes", "NoRoute") });
          return;
        }
        setRun({ phase: "done", routes: rs, key });
        announce(t("planner.found", { count: rs.length }));
      },
      (error: unknown) => {
        if (!isAbort(error)) setRun({ phase: "error", error });
      },
    );

    if (vehicle) {
      setCheck({ phase: "loading" });
      checkRouteForVehicle({ origin, destination: dest, vehicle_id: vehicle.vehicle_id }).then(
        (data) => !ctl.signal.aborted && setCheck({ phase: "done", data }),
        (error: unknown) => !ctl.signal.aborted && setCheck({ phase: "error", error }),
      );
    } else setCheck({ phase: "idle" });
  }

  function start(ev: React.FormEvent) {
    ev.preventDefault();
    search();
  }

  function cancel() {
    abortRef.current?.abort();
    setRun({ phase: "idle" });
    setCheck({ phase: "idle" });
    announce(t("planner.cancelled"));
  }

  function onMapPick(lat: number, lng: number) {
    const p: Picked = { lat, lng, label: t("planner.mapPoint") };
    if (pick === "origin") setOrigin(p);
    else if (pick === "dest") setDest(p);
    setPick(null);
  }

  const loading = run.phase === "loading";
  const flaggedList = flagState?.result?.flagged ?? [];
  const errKind = run.phase === "error" ? errorKind(run.error) : null;

  return (
    <>
      <PageHeader title={t("planner.title")} description={t("planner.description")} />
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:p-6">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel rail header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("planner.formTitle")}</h2></PanelHeader>}>
            <PanelBody>
              <form onSubmit={start} noValidate className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <PlacePicker label={t("form.origin")} required value={origin} onChange={setOrigin} error={errors.origin} hint={t("planner.nerHint")} />
                  <Button variant={pick === "origin" ? "primary" : "ghost"} size="sm" aria-pressed={pick === "origin"} onClick={() => setPick(pick === "origin" ? null : "origin")} className="self-start">
                    {pick === "origin" ? t("planner.clickMap") : t("planner.pickOnMap")}
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  <PlacePicker label={t("form.dest")} required value={dest} onChange={setDest} error={errors.dest} />
                  <Button variant={pick === "dest" ? "primary" : "ghost"} size="sm" aria-pressed={pick === "dest"} onClick={() => setPick(pick === "dest" ? null : "dest")} className="self-start">
                    {pick === "dest" ? t("planner.clickMap") : t("planner.pickOnMap")}
                  </Button>
                </div>
                <Field label={t("planner.vehicle")} hint={t("planner.vehicleHint")}>
                  <Select value={vehicleId} onValueChange={setVehicleId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("planner.noVehicle")}</SelectItem>
                      {(vehicles.data?.data ?? []).map((v) => <SelectItem key={v.vehicle_id} value={String(v.vehicle_id)}>{v.reg_no}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                {vehicles.error && !vehicles.data ? <p className="-mt-2 text-xs text-ink-3">{t("planner.vehiclesUnavailable")}</p> : null}
                {vehicle ? (
                  <p className="-mt-2 text-xs text-ink-2">
                    {t("fleetColumns.height")}: {nz(vehicle.height_m) === null ? t("common.notSet") : `${nz(vehicle.height_m)} m`} · {t("fleetColumns.weight")}: {nz(vehicle.gvw_tonnes) === null ? t("common.notSet") : `${nz(vehicle.gvw_tonnes)} t`} · {t("fleetColumns.width")}: {nz(vehicle.width_m) === null ? t("common.notSet") : `${nz(vehicle.width_m)} m`}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" loading={loading}>{t("planner.find")}</Button>
                  {loading ? <Button variant="secondary" onClick={cancel}>{c("actions.cancel")}</Button> : null}
                </div>
                {loading ? (
                  <p role="status" className="flex items-start gap-2 text-sm text-ink-2">
                    <Spinner label={t("planner.searching")} />
                    <span className="min-w-0">{elapsed >= 4 ? t("planner.slow", { seconds: elapsed }) : t("planner.searching")}</span>
                  </p>
                ) : null}
              </form>
            </PanelBody>
          </Panel>

          {run.phase === "error" ? (
            errKind === "no_safe_route" ? (
              <ErrorState
                kind="no_safe_route"
                title={t("planner.noRouteTitle")}
                body={t("planner.noRouteBody")}
                action={<Button variant="secondary" onClick={() => setRun({ phase: "idle" })}>{t("planner.changePoints")}</Button>}
              />
            ) : (
              <ApiErrorState error={run.error} onRetry={search} titleKey={errKind === "unavailable" ? "planner.routerDown" : undefined} />
            )
          ) : null}

          {check.phase !== "idle" ? (
            <Panel header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("planner.vehicleCheck")}</h2></PanelHeader>}>
              <PanelBody>
                {check.phase === "loading" ? (
                  <p role="status" className="text-sm text-ink-2">{t("planner.checking")}</p>
                ) : check.phase === "error" ? (
                  <ApiErrorState error={check.error} className="py-2" titleKey="planner.checkFailed" />
                ) : (
                  <div className="flex flex-col gap-2 text-sm">
                    <p>
                      {t("route.engine")}: <strong>{check.data.engine === "osrm" ? t("route.engineOsrm") : t("route.enginePg")}</strong>
                      {check.data.duration_s !== null ? ` · ${fmtDuration(check.data.duration_s)}` : ""}
                      {check.data.distance_km !== null ? ` · ${f.number(check.data.distance_km, { maximumFractionDigits: 1 })} km` : ""}
                    </p>
                    <p className="text-ink-2">{check.data.engine === "pgrouting" ? t("planner.checkPg") : t("planner.checkOk")}</p>
                    {check.data.warning || check.data.blocked_segments.length > 0 ? (
                      <div role="alert" className="rounded-control border border-danger/40 bg-sunken p-2">
                        <StateChip icon={Alert02Icon} tone="danger" label={t("planner.blockedWarning")} />
                        {check.data.blocked_segments.length > 0 ? (
                          <>
                            <p className="mt-1 text-xs text-ink-2">{t("planner.blockedIds")}</p>
                            <ul className="mt-1 flex flex-wrap gap-1 text-xs tabular-nums">
                              {check.data.blocked_segments.slice(0, 20).map((id) => <li key={id} className="rounded-chip border border-line px-1.5 py-0.5">{id}</li>)}
                            </ul>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )}
              </PanelBody>
            </Panel>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="relative h-80 overflow-hidden rounded-panel border border-line md:h-[26rem]">
            <MapCanvas>
              <FlyToTarget target={focus ? { lat: focus.lat, lon: focus.lon } : null} />
              {pick ? <ClickToPick onPick={onMapPick} /> : null}
              {origin ? <PointPin position={[origin.lat, origin.lng]} letter="A" label={t("form.origin")} /> : null}
              {dest ? <PointPin position={[dest.lat, dest.lng]} letter="B" label={t("form.dest")} /> : null}
              {paths.length > 0 ? <AltLines lines={paths} selected={selected} onSelect={setSelected} /> : null}
              {flaggedList.length > 0 ? <FlaggedLines lines={flaggedList} /> : null}
              {paths.length > 0 && run.phase === "done" ? <FitPath paths={paths.map((p) => p.path)} token={run.key} /> : null}
            </MapCanvas>
            <MapLegend className="absolute bottom-2 start-2 z-[500]" sections={{ roads: true, heat: false, markers: false }} />
          </div>
          {pick ? <p role="status" className="text-sm text-ink-2">{t("planner.clickMapHint")}</p> : null}

          {run.phase === "idle" ? (
            <EmptyState title={t("planner.empty")} body={t("planner.emptyBody")} />
          ) : loading ? null : run.phase === "done" ? (
            <section aria-labelledby="alts-h" className="flex flex-col gap-3">
              <h2 id="alts-h" className="font-display text-base font-semibold text-ink">{t("planner.alternatives", { count: routes.length })}</h2>
              <ul className="grid gap-2 md:grid-cols-2">
                {routes.map((r, i) => {
                  const risk = r.risk_summary;
                  const label = risk?.risk_label ?? "UNKNOWN";
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        aria-pressed={i === selected}
                        onClick={() => setSelected(i)}
                        className={cn(
                          "flex w-full min-w-0 flex-col gap-1.5 rounded-panel border bg-surface p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11",
                          i === selected ? "border-ink shadow-[inset_3px_0_0_var(--ink)]" : "border-line hover:bg-sunken",
                        )}
                      >
                        <span className="font-display text-sm font-semibold text-ink">
                          {i === 0 ? t("planner.recommended") : t("planner.alternative", { n: i })}
                          {i === selected ? <span className="ms-2 text-xs font-medium text-ink-2">{t("planner.shown")}</span> : null}
                        </span>
                        <span className="text-sm tabular-nums text-ink">
                          {f.number(r.distance / 1000, { maximumFractionDigits: 1 })} km · {fmtDuration(r.duration)}
                        </span>
                        <StateChip icon={RISK_ICON[label]} tone={RISK_TONE[label]} label={t(`risk.${label}`)} className="self-start" />
                        <span className="text-xs text-ink-2">
                          {risk && risk.max_risk_score !== null
                            ? t("planner.riskDetail", { max: risk.max_risk_score, high: risk.high_risk_segments, medium: risk.medium_risk_segments, scored: risk.scored_segments })
                            : t("planner.riskUnknown")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <Panel header={<PanelHeader><h3 className="font-display text-sm font-semibold text-ink">{t("planner.flaggedTitle")}</h3></PanelHeader>}>
                <PanelBody>
                  {!flagState ? (
                    <p role="status" className="flex items-center gap-2 text-sm text-ink-2"><Spinner label={t("planner.flaggedChecking")} />{t("planner.flaggedChecking")}</p>
                  ) : flagState.error ? (
                    <ApiErrorState error={flagState.error} className="py-2" titleKey="planner.flaggedFailed" />
                  ) : flaggedList.length === 0 ? (
                    <p className="text-sm text-ink-2">{t("planner.flaggedNone")}</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {flaggedList.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <StatusBadge status={s.status} label={c(`segmentStatus.${s.status}`)} />
                          <span className="min-w-0 break-words text-sm text-ink">{s.name ?? t("planner.unnamedRoad")}</span>
                          <span className="text-xs tabular-nums text-ink-3">#{s.id}{s.highway ? ` · ${s.highway}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {flagState?.result ? (
                    <p className="mt-2 text-xs text-ink-3">
                      {t("planner.flaggedNote", { meters: MATCH_M })}
                      {flagState.result.truncated || flagState.result.partialCoverage ? ` ${t("planner.flaggedPartial")}` : ""}
                    </p>
                  ) : null}
                </PanelBody>
              </Panel>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
