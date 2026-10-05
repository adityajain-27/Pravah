"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { DisruptionMarkers, FlyToTarget, HeatLayer, MapCanvas, MapLegend, SegmentLayer, SegmentListPanel, useSegments } from "@/components/map";
import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/ui/live-region";
import { Panel } from "@/components/ui/panel";
import type { PlaceResult } from "@/lib/api/geocode";
import type { Bbox } from "@/lib/geo";
import { useFormat, useT } from "@/lib/i18n";
import type { QueryStatus } from "@/lib/map/useBboxQuery";
import type { Disruption, RoadSegment } from "@/lib/types/api";
import { pointCoords } from "@/lib/types/api";
import { cn } from "@/lib/utils";
import { DisruptionDetailView, DisruptionList } from "./DisruptionPanel";
import { PlaceSearchBox } from "./PlaceSearchBox";
import { ReportSheet, type ReportPoint } from "./ReportSheet";
import { RiskLayerMenu, type RiskLayerState } from "./RiskLayerMenu";
import { SegmentCard } from "./SegmentCard";
import { useDisruptions } from "./useDisruptions";

type View = { bbox: Bbox; zoom: number };
type Fly = { lat: number; lon: number; zoom?: number; seq: number };

export function LiveMapView() {
  const t = useT("livemap");
  const tm = useT("map");
  const tc = useT("common");
  const f = useFormat();
  const announce = useAnnounce();

  const [view, setView] = useState<View | null>(null);
  const seg = useSegments(view?.bbox ?? null, view?.zoom ?? 7);
  const dis = useDisruptions();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [segment, setSegment] = useState<RoadSegment | null>(null);
  const [fly, setFly] = useState<Fly | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [risk, setRisk] = useState<RiskLayerState>({ on: false, riskType: "landslide", horizon: "24h" });
  const [riskStatus, setRiskStatus] = useState<QueryStatus>("idle");

  const [reportOpen, setReportOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState<ReportPoint | null>(null);

  const onMoveEnd = useCallback((bbox: Bbox, zoom: number) => setView({ bbox, zoom }), []);

  const selected = useMemo(() => dis.items.find((d) => d.disruption_id === selectedId) ?? null, [dis.items, selectedId]);

  // Tell screen readers when the list changes size (polling refreshes it quietly).
  const count = dis.items.length;
  useEffect(() => {
    if (dis.status === "ready") announce(t("panel.announce", { count }));
  }, [count, dis.status, announce, t]);

  function flyTo(lat: number, lon: number, zoom?: number) {
    setFly((prev) => ({ lat, lon, zoom, seq: (prev?.seq ?? 0) + 1 }));
  }

  const selectDisruption = useCallback((d: Disruption) => {
    setSelectedId(d.disruption_id);
    setSegment(null);
    setPanelOpen(true);
    const p = pointCoords(d.geom_centroid) ?? pointCoords(d.geom);
    if (p) setFly((prev) => ({ lat: p.lat, lon: p.lon, zoom: 12, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  function onPlace(p: PlaceResult) {
    flyTo(p.lat, p.lon, 12);
  }

  function startPick() {
    setReportOpen(false);
    setPicking(true);
  }

  function confirmPick() {
    if (view) {
      const { bbox } = view;
      setPoint({ lat: (bbox.min_lat + bbox.max_lat) / 2, lon: (bbox.min_lon + bbox.max_lon) / 2 });
    }
    setPicking(false);
    setReportOpen(true);
  }

  function onMapClick(p: { lat: number; lon: number }) {
    if (!picking) return;
    setPoint(p);
    setPicking(false);
    setReportOpen(true);
  }

  function cancelPick() {
    setPicking(false);
    setReportOpen(true);
  }

  const legend = <MapLegend defaultOpen={false} sections={{ roads: true, heat: risk.on, markers: true, reroute: false }} />;

  return (
    <div className="relative h-[calc(100dvh-3.5rem)] min-h-[28rem] w-full overflow-hidden">
      <MapCanvas
        onMoveEnd={onMoveEnd}
        onMapClick={picking ? onMapClick : undefined}
        layerMenu={<RiskLayerMenu value={risk} onChange={setRisk} status={riskStatus} />}
      >
        <SegmentLayer segments={seg.segments} onSelect={(s) => setSegment(s)} />
        {risk.on ? (
          <HeatLayer riskType={risk.riskType} horizon={risk.horizon} bbox={view?.bbox ?? null} onStatusChange={setRiskStatus} />
        ) : null}
        <DisruptionMarkers disruptions={dis.items} onSelect={selectDisruption} />
        <FlyToTarget key={fly?.seq ?? 0} target={fly} />
      </MapCanvas>

      <SegmentListPanel
        segments={seg.segments}
        onSelect={(s) => setSegment(s)}
        className={cn("absolute start-3 top-16 z-10 w-[min(22rem,calc(100%-5rem))]", picking && "hidden")}
      />

      {/* Top row: place search + report. Right 4.5rem is left free for the map's own controls. */}
      <div className={cn("absolute start-3 end-16 top-3 z-10 flex items-start gap-2", picking && "hidden")}>
        <PlaceSearchBox onPick={onPlace} className="min-w-0 flex-1 lg:max-w-sm lg:flex-none lg:basis-96" />
        <Button onClick={() => setReportOpen(true)} className="shrink-0 shadow-float max-sm:px-2.5">
          <HugeiconsIcon icon={AlertCircleIcon} size={18} aria-hidden="true" />
          <span className="max-sm:sr-only">{t("report.button")}</span>
        </Button>
      </div>

      {/* Data status, never blocking the map */}
      {seg.status === "loading" || seg.status === "error" || seg.truncated ? (
        <p
          role="status"
          className="absolute end-16 top-[4.25rem] z-10 max-w-[min(20rem,calc(100%-5rem))] rounded-control border border-line bg-surface px-2 py-1 text-xs text-ink-2 shadow-float max-lg:hidden"
        >
          {seg.status === "error" ? (
            <>
              {tm("segments.error")}{" "}
              <button type="button" className="underline" onClick={seg.refetch}>
                {tc("actions.retry")}
              </button>
            </>
          ) : seg.truncated ? (
            tm("segments.truncated")
          ) : (
            tm("segments.loading")
          )}
        </p>
      ) : null}

      {segment ? (
        <SegmentCard
          segment={segment}
          onClose={() => setSegment(null)}
          className={cn(
            "absolute start-3 top-[4.25rem] z-20 w-72 max-w-[calc(100%-5rem)] rounded-panel border border-line border-t-2 border-t-brand bg-surface p-3 text-ink shadow-pop lg:start-[25.5rem]",
            picking && "hidden",
          )}
        />
      ) : null}

      {/* Panel: left column on desktop, collapsible bottom sheet on mobile (map stays interactive). */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-10 flex flex-col lg:inset-x-auto lg:start-3 lg:top-[4.25rem] lg:bottom-3 lg:w-96",
          picking && "hidden",
        )}
      >
        <Panel
          rail
          aria-label={t("panel.region")}
          className={cn(
            "max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 lg:max-h-full",
            panelOpen ? "max-lg:h-[58dvh]" : "max-lg:h-auto",
          )}
        >
          <h1 className="sr-only">{t("panel.title")}</h1>
          <button
            type="button"
            aria-expanded={panelOpen}
            aria-controls="livemap-panel-body"
            aria-label={panelOpen ? t("panel.collapse") : t("panel.expand")}
            onClick={() => setPanelOpen((o) => !o)}
            className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-line px-3 py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus lg:pointer-events-none lg:min-h-0 lg:cursor-default"
          >
            <span className="min-w-0 break-words font-display text-base font-semibold" aria-hidden="true">
              {t("panel.title")}
            </span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-ink-2" aria-hidden="true">
              {dis.status === "ready" ? t("panel.count", { count: f.number(count) }) : null}
              <HugeiconsIcon icon={panelOpen ? ArrowDown01Icon : ArrowUp01Icon} size={16} className="lg:hidden" />
            </span>
          </button>
          <div
            id="livemap-panel-body"
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3", !panelOpen && "max-lg:hidden")}
          >
            {selected ? (
              <DisruptionDetailView summary={selected} onBack={() => setSelectedId(null)} />
            ) : (
              <DisruptionList state={dis} selectedId={selectedId} onSelect={selectDisruption} />
            )}
            <div className="mt-4 lg:hidden">{legend}</div>
          </div>
        </Panel>
      </div>

      <div className={cn("absolute end-3 bottom-8 z-10 max-lg:hidden", picking && "hidden")}>{legend}</div>

      {picking ? (
        <>
          <div
            role="img"
            aria-label={t("report.pickCrosshair")}
            className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          >
            <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
              <circle cx="22" cy="22" r="9" fill="none" stroke="var(--paper)" strokeWidth="5" />
              <circle cx="22" cy="22" r="9" fill="none" stroke="var(--brand)" strokeWidth="2.5" />
              <path d="M22 2v12M22 30v12M2 22h12M30 22h12" stroke="var(--paper)" strokeWidth="5" />
              <path d="M22 2v12M22 30v12M2 22h12M30 22h12" stroke="var(--ink)" strokeWidth="2.5" />
            </svg>
          </div>
          <div className="absolute inset-x-3 bottom-4 z-20 flex flex-col gap-3 rounded-panel border border-line bg-surface p-3 shadow-pop sm:start-1/2 sm:w-[28rem] sm:-translate-x-1/2">
            <p className="text-sm">{t("report.pickHint")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={cancelPick}>
                {tc("actions.cancel")}
              </Button>
              <Button onClick={confirmPick}>{t("report.pickConfirm")}</Button>
            </div>
          </div>
        </>
      ) : null}

      <ReportSheet
        open={reportOpen}
        onOpenChange={setReportOpen}
        point={point}
        onPointChange={setPoint}
        onPickOnMap={startPick}
      />
    </div>
  );
}
