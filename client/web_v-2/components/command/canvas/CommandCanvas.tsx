"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon, ArrowUp01Icon, ListViewIcon, Notification01Icon,
} from "@hugeicons/core-free-icons";
import {
  DisruptionMarkers, FlyToTarget, HeatLayer, MapCanvas, MapLegend, SegmentLayer, SegmentListPanel, useSegments,
} from "@/components/map";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { Bbox } from "@/lib/geo";
import { PREDICTION_REFRESH_ROLES } from "@/lib/roles";
import { useT } from "@/lib/i18n";
import { pointCoords, type Disruption, type RoadSegment } from "@/lib/types/api";
import { useAuthStore } from "@/store/authStore";
import { useMapFocusStore } from "@/store/mapFocusStore";
import { cn } from "@/lib/utils";
import { DisruptionListView } from "./DisruptionListView";
import { LayerMenu } from "./LayerMenu";
import { RefreshPredictions } from "./RefreshPredictions";
import { StatusPill } from "./StatusPill";
import { TruckLayer } from "./TruckLayer";
import { DEFAULT_LAYERS, TRUCK_CAP, type LayerState } from "./layers";
import { errorKind } from "./errors";
import { useActiveTrips, useDisruptionsFeed } from "./useCommandData";
import { useMediaQuery } from "./useMediaQuery";

const MetricStrip = dynamic(() => import("@/components/command/panels").then((m) => m.MetricStrip), {
  ssr: false,
  loading: () => <Skeleton className="h-20 w-full" />,
});
const EventStream = dynamic(() => import("@/components/command/panels").then((m) => m.EventStream), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-40 w-full" />,
});
const DisruptionDrawer = dynamic(() => import("@/components/command/panels").then((m) => m.DisruptionDrawer), { ssr: false });
const SegmentInspector = dynamic(() => import("@/components/command/panels").then((m) => m.SegmentInspector), { ssr: false });

const FLY_ZOOM = 12;

export function CommandCanvas() {
  const t = useT("command");
  const role = useAuthStore((s) => s.user?.role);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const [viewport, setViewport] = useState<{ bbox: Bbox; zoom: number } | null>(null);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [disruptionId, setDisruptionId] = useState<string | null>(null);
  const [segment, setSegment] = useState<RoadSegment | null>(null);
  const [fly, setFly] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [streamOverride, setStreamOverride] = useState<boolean | null>(null);
  const [metricsOverride, setMetricsOverride] = useState<boolean | null>(null);
  const [heatNonce, setHeatNonce] = useState(0);

  const streamOpen = streamOverride ?? isDesktop;
  const metricsOpen = metricsOverride ?? isDesktop;

  const disruptions = useDisruptionsFeed();
  const trips = useActiveTrips();
  const segments = useSegments(layers.segments && viewport ? viewport.bbox : null, viewport?.zoom ?? 7);

  // Place search / palette → fly, then clear so it does not re-fire.
  const focusTarget = useMapFocusStore((s) => s.target);
  const [seenFocus, setSeenFocus] = useState<typeof focusTarget>(null);
  if (focusTarget && focusTarget !== seenFocus) {
    setSeenFocus(focusTarget);
    setFly({ lat: focusTarget.lat, lon: focusTarget.lon, zoom: FLY_ZOOM });
  }
  useEffect(() => {
    if (focusTarget) useMapFocusStore.getState().clear();
  }, [focusTarget]);

  const onMoveEnd = useCallback((bbox: Bbox, zoom: number) => setViewport({ bbox, zoom }), []);
  const patchLayers = useCallback((p: Partial<LayerState>) => setLayers((l) => ({ ...l, ...p })), []);

  const selectDisruption = useCallback((id: string, at?: Disruption) => {
    setSegment(null);
    setDisruptionId(id);
    const d = at;
    const pt = d ? (pointCoords(d.geom_centroid) ?? pointCoords(d.geom)) : null;
    if (pt) setFly({ lat: pt.lat, lon: pt.lon, zoom: FLY_ZOOM });
  }, []);

  const onStreamSelect = useCallback(
    (id: string) => {
      const d = disruptions.data.find((x) => String(x.disruption_id) === String(id));
      selectDisruption(String(id), d);
    },
    [disruptions.data, selectDisruption],
  );

  const shownTrips = useMemo(() => trips.data.slice(0, TRUCK_CAP), [trips.data]);
  const canRefresh = !!role && (PREDICTION_REFRESH_ROLES as readonly string[]).includes(role);
  const updatedAt = Math.max(disruptions.updatedAt ?? 0, trips.updatedAt ?? 0) || null;

  const errors = [
    disruptions.error ? { key: "disruptions", kind: disruptions.error, retry: disruptions.reload } : null,
    trips.error ? { key: "trips", kind: trips.error, retry: trips.reload } : null,
    segments.status === "error" && layers.segments
      ? { key: "segments", kind: errorKind(segments.error), retry: segments.refetch }
      : null,
  ].filter((e): e is { key: string; kind: ReturnType<typeof errorKind>; retry: () => void } => e !== null);

  return (
    <div className="relative isolate h-full w-full overflow-hidden">
      <h1 className="sr-only">{t("canvas.title")}</h1>

      <MapCanvas className="h-full" onMoveEnd={onMoveEnd} layerMenu={<LayerMenu layers={layers} onChange={patchLayers} />}>
        {layers.segments ? <SegmentLayer segments={segments.segments} onSelect={(s) => { setDisruptionId(null); setSegment(s); }} /> : null}
        {layers.heat ? (
          <HeatLayer
            key={heatNonce}
            riskType={layers.riskType}
            horizon={layers.horizon}
            bbox={viewport?.bbox ?? null}
          />
        ) : null}
        {layers.disruptions ? (
          <DisruptionMarkers
            disruptions={disruptions.data}
            onSelect={(d) => selectDisruption(String(d.disruption_id), d)}
          />
        ) : null}
        {layers.trucks ? <TruckLayer trips={shownTrips} /> : null}
        <FlyToTarget target={fly} />
      </MapCanvas>

      {layers.segments ? (
        <SegmentListPanel
          segments={segments.segments}
          onSelect={(s) => { setDisruptionId(null); setSegment(s); }}
          className="absolute start-3 bottom-3 z-[1000] w-[min(22rem,calc(100%-5rem))]"
        />
      ) : null}

      {/* Top-left: metrics + status row. The wrapper ignores pointer events so the map stays draggable around it. */}
      <div className="pointer-events-none absolute start-3 top-3 z-[1000] flex w-[min(28rem,calc(100%-5rem))] flex-col gap-2">
        <div className="pointer-events-auto flex flex-col gap-1">
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            aria-expanded={metricsOpen}
            aria-controls="canvas-metrics"
            onClick={() => setMetricsOverride(!metricsOpen)}
          >
            {metricsOpen ? t("canvas.metrics.hide") : t("canvas.metrics.show")}
            <HugeiconsIcon icon={metricsOpen ? ArrowUp01Icon : ArrowDown01Icon} size={14} aria-hidden="true" />
          </Button>
          <div id="canvas-metrics" hidden={!metricsOpen}>
            {metricsOpen ? <MetricStrip /> : null}
          </div>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <StatusPill updatedAt={updatedAt} />
          <Button variant="secondary" size="sm" onClick={() => setListOpen(true)}>
            <HugeiconsIcon icon={ListViewIcon} size={14} aria-hidden="true" />
            {t("canvas.list.open")}
          </Button>
          {canRefresh ? <RefreshPredictions horizon={layers.horizon} onDone={() => setHeatNonce((n) => n + 1)} /> : null}
        </div>
        {layers.trucks && trips.data.length > TRUCK_CAP ? (
          <p className="pointer-events-auto w-fit rounded-control border border-line bg-surface px-2 py-1 text-xs text-ink-2 shadow-float">
            {t("canvas.trucks.cap", { shown: TRUCK_CAP, total: trips.data.length })}
          </p>
        ) : null}
        {errors.map((e) => (
          <ErrorState
            key={e.key}
            kind={e.kind}
            title={t(`canvas.errors.${e.key}`)}
            body={t(`canvas.errorKind.${e.kind}`)}
            onRetry={e.retry}
            retryLabel={t("canvas.retry")}
            className="pointer-events-auto rounded-panel border border-line bg-surface py-3 shadow-float"
          />
        ))}
      </div>

      {/* Bottom-left legend */}
      <div className="absolute bottom-3 start-3 z-[1000] max-lg:bottom-16" hidden={streamOpen && !isDesktop}>
        <MapLegend defaultOpen={false} />
      </div>

      {/* Events: right rail on desktop, bottom sheet below 1024px. Never modal. */}
      <div
        className={cn(
          "absolute z-[1000] flex flex-col gap-2",
          "inset-x-2 bottom-2 max-h-[55%]",
          "lg:inset-x-auto lg:end-3 lg:top-60 lg:bottom-3 lg:max-h-none lg:w-80",
        )}
      >
        <Button
          variant="secondary"
          size="sm"
          className="self-end"
          aria-expanded={streamOpen}
          aria-controls="canvas-events"
          onClick={() => setStreamOverride(!streamOpen)}
        >
          <HugeiconsIcon icon={Notification01Icon} size={14} aria-hidden="true" />
          {streamOpen ? t("canvas.events.hide") : t("canvas.events.show")}
        </Button>
        <div id="canvas-events" hidden={!streamOpen} className="min-h-0 flex-1 overflow-hidden rounded-panel">
          {streamOpen ? <EventStream onSelectDisruption={onStreamSelect} /> : null}
        </div>
      </div>

      {listOpen ? (
        <DisruptionListView
          disruptions={disruptions.data}
          onClose={() => setListOpen(false)}
          onSelect={(d) => {
            setListOpen(false);
            selectDisruption(String(d.disruption_id), d);
          }}
        />
      ) : null}

      <DisruptionDrawer disruptionId={disruptionId} onClose={() => setDisruptionId(null)} />
      <SegmentInspector segment={segment} onClose={() => setSegment(null)} />
    </div>
  );
}
