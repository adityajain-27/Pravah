"use client";

import { useId, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { RiskScale } from "@/components/ui/risk-scale";
import { StatusGlyph } from "@/components/ui/status-badge";
import { SEGMENT_STATUS_META, SEGMENT_STATUSES } from "@/components/ui/status-meta";
import { useT } from "@/lib/i18n";
import { confidenceTier, disruptionGlyphSvg, truckGlyphSvg } from "@/lib/map/glyphs";
import { cn } from "@/lib/utils";

export interface MapLegendProps {
  className?: string;
  defaultOpen?: boolean;
  /** Which sections to show. Defaults: roads, heat, markers on; reroute off. */
  sections?: { roads?: boolean; heat?: boolean; markers?: boolean; reroute?: boolean };
}

function LineSample({ stroke, weight, dash, ticks, soft }: { stroke: string; weight: number; dash?: string; ticks?: boolean; soft?: boolean }) {
  return (
    <svg width="44" height="14" viewBox="0 0 44 14" aria-hidden="true" focusable="false" className="shrink-0">
      {!soft ? <line x1="2" y1="7" x2="42" y2="7" stroke="var(--paper)" strokeWidth={weight + 3} strokeLinecap="round" /> : null}
      <line
        x1="2"
        y1="7"
        x2="42"
        y2="7"
        stroke={stroke}
        strokeWidth={weight}
        strokeDasharray={dash}
        strokeLinecap={soft ? "round" : "butt"}
      />
      {ticks
        ? [10, 20, 30, 40].map((x) => <line key={x} x1={x} y1="1.5" x2={x} y2="12.5" stroke={stroke} strokeWidth="2" />)
        : null}
    </svg>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <li className="flex items-center gap-2 text-sm text-ink">{children}</li>;
}

function Html({ html }: { html: string }) {
  // Trusted static SVG from lib/map/glyphs (no user input).
  return <span aria-hidden="true" className="inline-flex shrink-0" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MapLegend({ className, defaultOpen = true, sections }: MapLegendProps) {
  const t = useT("map");
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const show = { roads: true, heat: true, markers: true, reroute: false, ...sections };

  return (
    <section aria-label={t("legend.title")} className={cn("w-64 max-w-full rounded-panel border border-line bg-surface text-ink shadow-float", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-10 w-full items-center justify-between gap-2 rounded-panel px-3 py-2 text-start font-ui text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
      >
        <span className="min-w-0 break-words">{open ? t("legend.hide") : t("legend.show")}</span>
        <HugeiconsIcon icon={open ? ArrowUp01Icon : ArrowDown01Icon} size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {open ? (
        <div id={id} className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {show.roads ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-2xs font-medium uppercase tracking-wide text-ink-3">{t("legend.roads")}</p>
              <ul className="flex flex-col gap-1.5">
                {SEGMENT_STATUSES.map((s) => {
                  const m = SEGMENT_STATUS_META[s];
                  return (
                    <Row key={s}>
                      <span style={{ color: `var(${m.cssVar})` }} className="inline-flex">
                        <StatusGlyph status={s} size={16} />
                      </span>
                      <LineSample stroke={`var(${m.cssVar})`} weight={m.weight} dash={m.dash} ticks={m.ticks} />
                      <span className="min-w-0 break-words">{t(`status.${s}`)}</span>
                    </Row>
                  );
                })}
                <Row>
                  <span className="inline-block w-4 shrink-0" aria-hidden="true" />
                  <LineSample stroke="var(--ink-3)" weight={1.5} dash="1 5" soft />
                  <span className="min-w-0 break-words">{t("status.unknown")}</span>
                </Row>
              </ul>
            </div>
          ) : null}
          {show.heat ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-2xs font-medium uppercase tracking-wide text-ink-3">{t("legend.risk")}</p>
              <RiskScale label={t("legend.riskLabel")} lowLabel={t("legend.riskLow")} highLabel={t("legend.riskHigh")} />
            </div>
          ) : null}
          {show.markers ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-2xs font-medium uppercase tracking-wide text-ink-3">{t("legend.markers")}</p>
              <ul className="flex flex-col gap-1.5">
                <Row>
                  <Html html={truckGlyphSvg(0, false, 22)} />
                  <span className="min-w-0 break-words">{t("legend.truck")}</span>
                </Row>
                <Row>
                  <Html html={truckGlyphSvg(0, true, 22)} />
                  <span className="min-w-0 break-words">{t("legend.truckStale")}</span>
                </Row>
                <Row>
                  <Html html={disruptionGlyphSvg("active", confidenceTier(0.9), 22)} />
                  <span className="min-w-0 break-words">{t("legend.disruptionActive")}</span>
                </Row>
                <Row>
                  <Html html={disruptionGlyphSvg("monitoring", confidenceTier(0.5), 22)} />
                  <span className="min-w-0 break-words">{t("legend.disruptionMonitoring")}</span>
                </Row>
                <Row>
                  <Html html={disruptionGlyphSvg("resolved", confidenceTier(null), 22)} />
                  <span className="min-w-0 break-words">{t("legend.disruptionResolved")}</span>
                </Row>
              </ul>
              <p className="text-2xs text-ink-3">{t("legend.confidenceNote")}</p>
            </div>
          ) : null}
          {show.reroute ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-2xs font-medium uppercase tracking-wide text-ink-3">{t("legend.reroute")}</p>
              <ul className="flex flex-col gap-1.5">
                <Row>
                  <LineSample stroke="var(--ink-3)" weight={4} dash="4 8" />
                  <span className="min-w-0 break-words">{t("legend.oldRoute")}</span>
                </Row>
                <Row>
                  <LineSample stroke="var(--info)" weight={6} />
                  <span className="min-w-0 break-words">{t("legend.newRoute")}</span>
                </Row>
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
