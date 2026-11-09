"use client";

import { Fragment, useMemo, useState } from "react";
import { Circle, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { num, timeAgo, titleize } from "@/lib/format";
import { multiLineCoords, pointCoords, polygonCoords, type Alert, type DistrictAccessibility, type Disruption, type FieldReport, type GeoJsonGeometry } from "@/lib/types/api";
import { describeWmo, radarTileUrl, type WeatherNow } from "@/lib/api/weather";
import type { RadarState } from "./useMapData";
import { clusterPoints } from "./cluster";
import {
  ALERT_COLOR, BAND_COLOR, REPORT_COLOR, SEVERITY_COLOR, TYPE_LABEL,
  alertIcon, clusterIcon, disruptionIcon, districtIcon, glyph, reportIcon, typeGlyphName, weatherIcon, windArrowHtml,
} from "./icons";

export function useZoomState() {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  return zoom;
}

/* ------------------------------------------------------------- tiny parts */

function Card({ color, icon, title, sub, rows, children }: { color: string; icon: string; title: string; sub?: string; rows?: [string, React.ReactNode][]; children?: React.ReactNode }) {
  return (
    <div className="pm-card" style={{ ["--c" as string]: color }}>
      <div className="pm-card-h">
        <span className="pm-card-ic" dangerouslySetInnerHTML={{ __html: glyph(icon, 16, 2.1) }} />
        <div className="min-w-0">
          <h4>{title}</h4>
          {sub && <small>{sub}</small>}
        </div>
      </div>
      {rows && rows.length > 0 && (
        <dl>
          {rows.map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {children}
    </div>
  );
}

const Pill = ({ color, children }: { color: string; children: React.ReactNode }) => (
  <span className="pm-pill" style={{ ["--c" as string]: color }}>{children}</span>
);

function ringsOf(geom: GeoJsonGeometry | null | undefined): [number, number][][] {
  if (!geom) return [];
  if (geom.type === "Polygon") {
    const r = polygonCoords(geom);
    return r ? [r] : [];
  }
  if (geom.type === "MultiPolygon") {
    return (geom.coordinates as unknown as number[][][][])
      .map((poly) => poly?.[0]?.map(([lon, lat]) => [lat, lon] as [number, number]))
      .filter((r): r is [number, number][] => Array.isArray(r) && r.length >= 3);
  }
  return [];
}

function centerOf(geom: GeoJsonGeometry | null | undefined): { lat: number; lon: number } | null {
  const p = pointCoords(geom);
  if (p) return p;
  const rings = ringsOf(geom);
  if (rings.length === 0) return null;
  const b = L.latLngBounds(rings.flat());
  const c = b.getCenter();
  return { lat: c.lat, lon: c.lng };
}

/* ------------------------------------------------------------------ radar */

export function RadarLayer({ radar, opacity = 0.62 }: { radar: RadarState; opacity?: number }) {
  if (!radar.host || radar.frames.length === 0) return null;
  return (
    <>
      {radar.frames.map((f, i) => (
        <TileLayer
          key={f.path}
          url={radarTileUrl(radar.host!, f.path)}
          opacity={i === radar.idx ? opacity : 0}
          zIndex={250}
          maxNativeZoom={7}
          maxZoom={19}
          className="pm-radar-frame"
          attribution='Radar &copy; <a href="https://www.rainviewer.com">RainViewer</a>'
        />
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- weather */

export function WeatherLayer({ districts, byId }: { districts: DistrictAccessibility[]; byId: Map<string, WeatherNow> }) {
  const map = useMap();
  const zoom = useZoomState();
  const items = useMemo(
    () =>
      districts
        .filter((d) => d.hq && byId.has(String(d.district_id)))
        .map((d) => ({ d, w: byId.get(String(d.district_id))!, lat: d.hq!.lat, lon: d.hq!.lon })),
    [districts, byId],
  );
  const clusters = useMemo(() => clusterPoints(items, map, zoom, { radiusPx: 78, maxZoom: 10 }), [items, map, zoom]);

  return (
    <>
      {clusters.map((c) => {
        const rep = c.items.reduce((a, b) => (b.w.rainMm > a.w.rainMm || (b.w.rainMm === a.w.rainMm && b.w.rain24Mm > a.w.rain24Mm) ? b : a));
        const w = rep.w;
        const multi = c.items.length > 1;
        return (
          <Marker
            key={multi ? `wc-${c.lat.toFixed(3)}-${c.lon.toFixed(3)}-${c.items.length}` : `w-${rep.d.district_id}`}
            position={[c.lat, c.lon]}
            icon={weatherIcon({ kind: w.kind, isDay: w.isDay, tempC: w.tempC, rainMm: w.rainMm, count: c.items.length })}
            eventHandlers={multi ? { click: (e) => map.flyToBounds(L.latLngBounds(c.items.map((i) => [i.lat, i.lon] as [number, number])), { padding: [60, 60], maxZoom: 10, duration: 0.6 }) && e } : undefined}
          >
            {!multi && (
              <Popup className="pm-popup" closeButton={false} maxWidth={300}>
                <Card
                  color="#2563eb"
                  icon={w.isDay || w.kind !== "clear" ? w.kind : "night"}
                  title={rep.d.name}
                  sub={`${describeWmo(w.code).label}${rep.d.state_name ? ` · ${rep.d.state_name}` : ""}`}
                  rows={[
                    ["Temperature", `${w.tempC.toFixed(1)} °C`],
                    ["Rain, last hour", `${w.rainMm.toFixed(1)} mm`],
                    ["Rain, next 24 h", `${w.rain24Mm.toFixed(1)} mm`],
                    ["Wind", <span key="w" dangerouslySetInnerHTML={{ __html: `${windArrowHtml(w.windDir)} ${Math.round(w.windKmh)} km/h, gusts ${Math.round(w.gustKmh)}` }} />],
                    ["Observed", w.time.replace("T", " ")],
                  ]}
                />
              </Popup>
            )}
            {multi && (
              <Tooltip direction="top" offset={[0, -14]} className="pm-tip">
                {c.items.length} districts · wettest {rep.d.name}
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------ disruptions */

export function DisruptionLayer({
  disruptions, selectedId, onSelect, showBuffers,
}: { disruptions: Disruption[]; selectedId: number | null; onSelect: (id: number | null) => void; showBuffers: boolean }) {
  const buffers = useMemo(
    () =>
      disruptions
        .filter((d) => d.status === "active")
        .map((d) => ({ d, lines: multiLineCoords(d.geom), ring: polygonCoords(d.geom), point: pointCoords(d.geom_centroid) }))
        .filter((x) => x.lines || x.ring || x.point),
    [disruptions],
  );
  const markers = useMemo(
    () => disruptions.map((d) => ({ d, p: pointCoords(d.geom_centroid) })).filter((x): x is { d: Disruption; p: { lat: number; lon: number } } => !!x.p),
    [disruptions],
  );
  const pick = (id: number) => onSelect(id === selectedId ? null : id);

  return (
    <>
      {showBuffers &&
        buffers.map(({ d, lines, ring, point }) => {
          const color = SEVERITY_COLOR[d.severity];
          const sel = d.disruption_id === selectedId;
          if (lines && lines.length > 0)
            return lines.map((l, i) => (
              <Polyline key={`c-${d.disruption_id}-${i}`} positions={l} pathOptions={{ color, weight: sel ? 8 : 6, opacity: 0.9 }} eventHandlers={{ click: () => pick(d.disruption_id) }} />
            ));
          const style = { color, fillColor: color, fillOpacity: sel ? 0.28 : 0.14, weight: sel ? 2.5 : 1.5, dashArray: "5 5" };
          return ring ? (
            <Polygon key={`b-${d.disruption_id}`} positions={ring} pathOptions={style} eventHandlers={{ click: () => pick(d.disruption_id) }} />
          ) : (
            <Circle key={`b-${d.disruption_id}`} center={[point!.lat, point!.lon]} radius={1000} pathOptions={style} eventHandlers={{ click: () => pick(d.disruption_id) }} />
          );
        })}
      {markers.map(({ d, p }) => (
        <Marker
          key={d.disruption_id}
          position={[p.lat, p.lon]}
          icon={disruptionIcon({ type: d.type, severity: d.severity, status: d.status, selected: d.disruption_id === selectedId })}
          zIndexOffset={d.severity === "critical" ? 800 : d.severity === "high" ? 600 : 400}
          eventHandlers={{ click: () => pick(d.disruption_id) }}
        >
          <Tooltip direction="top" offset={[0, -34]} className="pm-tip">
            {TYPE_LABEL[d.type] ?? titleize(d.type)} · {d.severity} · {d.status}
            {d.zone_name ? ` · ${d.zone_name}` : ""} · {timeAgo(d.started_at)}
          </Tooltip>
        </Marker>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- reports */

export function ReportLayer({ reports, onReview }: { reports: FieldReport[]; onReview?: () => void }) {
  const map = useMap();
  const zoom = useZoomState();
  const items = useMemo(
    () => reports.filter((r) => r.lat != null && r.lon != null).map((r) => ({ r, lat: r.lat as number, lon: r.lon as number })),
    [reports],
  );
  const clusters = useMemo(() => clusterPoints(items, map, zoom, { radiusPx: 56, maxZoom: 11 }), [items, map, zoom]);
  return (
    <>
      {clusters.map((c) => {
        if (c.items.length > 1)
          return (
            <Marker
              key={`rc-${c.lat.toFixed(3)}-${c.lon.toFixed(3)}-${c.items.length}`}
              position={[c.lat, c.lon]}
              icon={clusterIcon(c.items.length, REPORT_COLOR.pending)}
              eventHandlers={{ click: () => map.flyToBounds(L.latLngBounds(c.items.map((i) => [i.lat, i.lon] as [number, number])), { padding: [70, 70], maxZoom: 12, duration: 0.6 }) }}
            >
              <Tooltip direction="top" offset={[0, -16]} className="pm-tip">{c.items.length} field reports</Tooltip>
            </Marker>
          );
        const r = c.items[0].r;
        return (
          <Marker key={`r-${r.report_id}`} position={[c.lat, c.lon]} icon={reportIcon(r.status, r.severity)} zIndexOffset={300}>
            <Popup className="pm-popup" closeButton={false} maxWidth={300}>
              <Card
                color={REPORT_COLOR[r.status]}
                icon="camera"
                title={`${TYPE_LABEL[r.type] ?? titleize(r.type)} report`}
                sub={`#${r.report_id} · ${timeAgo(r.captured_at)}`}
                rows={[
                  ["Status", <Pill key="s" color={REPORT_COLOR[r.status]}>{r.status}</Pill>],
                  ["Severity", <Pill key="v" color={SEVERITY_COLOR[r.severity]}>{r.severity}</Pill>],
                  ...(r.highway_ref ? ([["Highway", r.highway_ref]] as [string, React.ReactNode][]) : []),
                  ...(r.landmark_a ? ([["Near", [r.landmark_a, r.landmark_b].filter(Boolean).join(" – ")]] as [string, React.ReactNode][]) : []),
                  ...(r.gps_accuracy_m != null ? ([["GPS accuracy", `±${Math.round(r.gps_accuracy_m)} m`]] as [string, React.ReactNode][]) : []),
                  ...(r.photo_keys?.length ? ([["Photos", String(r.photo_keys.length)]] as [string, React.ReactNode][]) : []),
                ]}
              >
                {(r.ai_caption || r.description) && <p>{r.ai_caption ?? r.description}</p>}
                {onReview && r.status === "pending" && (
                  <button onClick={onReview} className="mt-2.5 w-full rounded-lg bg-teal-600 py-1.5 text-[11.5px] font-semibold text-white hover:bg-teal-500">Review in Reports</button>
                )}
              </Card>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

/* ----------------------------------------------------------------- alerts */

export function AlertLayer({ alerts, onOpenDisruption }: { alerts: Alert[]; onOpenDisruption: (id: number) => void }) {
  const shapes = useMemo(
    () => alerts.map((a) => ({ a, rings: ringsOf(a.geom), c: centerOf(a.geom) })).filter((x) => x.c),
    [alerts],
  );
  return (
    <>
      {shapes.map(({ a, rings, c }) => {
        const color = ALERT_COLOR[a.severity as keyof typeof ALERT_COLOR] ?? "#64748b";
        const title = a.headline ?? a.disruption_title ?? titleize(a.disruption_type ?? a.type);
        return (
          <Fragment key={a.alert_id}>
            {rings.map((r, i) => (
              <Polygon key={i} positions={r} pathOptions={{ color, weight: 1.5, dashArray: "4 6", fillColor: color, fillOpacity: 0.08 }} interactive={false} />
            ))}
            <Marker position={[c!.lat, c!.lon]} icon={alertIcon(a.severity)} zIndexOffset={700}>
              <Popup className="pm-popup" closeButton={false} maxWidth={320}>
                <Card
                  color={color}
                  icon={typeGlyphName(a.disruption_type)}
                  title={title}
                  sub={`${a.source === "sachet" || a.tag === "sachet" ? "SACHET / IMD" : a.source === "model" ? "PRAVAH model" : "Alert"} · ${timeAgo(a.created_at)}`}
                  rows={[
                    ["Severity", <Pill key="s" color={color}>{String(a.severity)}</Pill>],
                    ["Kind", titleize(String(a.type))],
                    ...(a.zone_name ? ([["Area", a.zone_name]] as [string, React.ReactNode][]) : []),
                    ...(a.expires_at || a.expires ? ([["Expires", new Date((a.expires_at ?? a.expires) as string).toLocaleString()]] as [string, React.ReactNode][]) : []),
                  ]}
                >
                  {(a.description ?? a.disruption_description) && <p>{String(a.description ?? a.disruption_description).slice(0, 220)}</p>}
                  {a.disruption_id != null && (
                    <button onClick={() => onOpenDisruption(a.disruption_id as number)} className="mt-2.5 w-full rounded-lg bg-neutral-900 py-1.5 text-[11.5px] font-semibold text-white hover:bg-neutral-700">Open disruption</button>
                  )}
                </Card>
              </Popup>
            </Marker>
          </Fragment>
        );
      })}
    </>
  );
}

/* -------------------------------------------------------------- districts */

export function DistrictLayer({ districts }: { districts: DistrictAccessibility[] }) {
  const map = useMap();
  const zoom = useZoomState();
  const items = useMemo(() => districts.filter((d) => d.hq).map((d) => ({ d, lat: d.hq!.lat, lon: d.hq!.lon })), [districts]);
  const clusters = useMemo(() => clusterPoints(items, map, zoom, { radiusPx: 60, maxZoom: 9.5 }), [items, map, zoom]);
  const rank = { good: 0, degraded: 1, poor: 2, isolated: 3 } as const;
  return (
    <>
      {clusters.map((c) => {
        if (c.items.length > 1) {
          const worst = c.items.reduce((a, b) => ((b.d.is_cut_off ? 4 : b.d.band ? rank[b.d.band] : -1) > (a.d.is_cut_off ? 4 : a.d.band ? rank[a.d.band] : -1) ? b : a));
          const color = worst.d.is_cut_off ? "#dc2626" : worst.d.band ? BAND_COLOR[worst.d.band] : "#94a3b8";
          return (
            <Marker
              key={`dc-${c.lat.toFixed(3)}-${c.lon.toFixed(3)}-${c.items.length}`}
              position={[c.lat, c.lon]}
              icon={clusterIcon(c.items.length, color)}
              eventHandlers={{ click: () => map.flyToBounds(L.latLngBounds(c.items.map((i) => [i.lat, i.lon] as [number, number])), { padding: [70, 70], maxZoom: 10, duration: 0.6 }) }}
            >
              <Tooltip direction="top" offset={[0, -16]} className="pm-tip">{c.items.length} districts · worst: {worst.d.name}</Tooltip>
            </Marker>
          );
        }
        const d = c.items[0].d;
        const color = d.is_cut_off ? "#dc2626" : d.band ? BAND_COLOR[d.band] : "#94a3b8";
        const idx = num(d.accessibility_index);
        const conn = num(d.connectivity);
        return (
          <Marker key={`d-${d.district_id}`} position={[c.lat, c.lon]} icon={districtIcon(d.band, !!d.is_cut_off, d.name)} zIndexOffset={d.is_cut_off ? 650 : 200}>
            <Popup className="pm-popup" closeButton={false} maxWidth={320}>
              <Card
                color={color}
                icon="hq"
                title={d.name}
                sub={`${d.state_name ?? "District"} · ${d.computed_at ? `scored ${timeAgo(d.computed_at)}` : "not yet scored"}${d.stale ? " · stale" : ""}`}
                rows={[
                  ["Accessibility", d.is_cut_off ? <Pill key="a" color="#dc2626">cut off</Pill> : d.band ? <Pill key="a" color={color}>{d.band}</Pill> : "—"],
                  ["Index", idx != null ? idx.toFixed(2) : "—"],
                  ["Road connectivity", conn != null ? `${Math.round(conn * 100)}%` : "—"],
                  ...(d.baseline_duration_s != null ? ([["Baseline drive", `${Math.round(d.baseline_duration_s / 3600 * 10) / 10} h`]] as [string, React.ReactNode][]) : []),
                ]}
              >
                {d.supply_gaps && d.supply_gaps.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {d.supply_gaps.map((g, i) => (
                      <Pill key={i} color={g.severity === "critical" ? "#dc2626" : g.severity === "shortage" ? "#ea580c" : "#d97706"}>
                        {titleize(g.commodity_type)}{g.stock_days_remaining != null ? ` · ${Math.round(Number(g.stock_days_remaining) * 10) / 10}d` : ""}
                      </Pill>
                    ))}
                  </div>
                )}
              </Card>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}