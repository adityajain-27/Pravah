"use client";

import { motion, useReducedMotion } from "framer-motion";
import { SEGMENT_STATUS_META } from "@/components/ui/status-meta";
import { useT } from "@/lib/i18n";
import { VIEW_H, VIEW_W, type WeaveData, type WeavePoint } from "./useNetworkWeave";

const DRAW_SECONDS = 2.4;

/** Deterministic pseudo-random in [0,1) so a given disruption always frays the same way. */
function rnd(seed: number, i: number): number {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function Fray({ p, animate }: { p: WeavePoint; animate: boolean }) {
  const strands = Array.from({ length: 7 }, (_, i) => {
    const a = rnd(p.id, i) * Math.PI * 2;
    const len = 10 + rnd(p.id, i + 9) * 12;
    const bend = (rnd(p.id, i + 20) - 0.5) * 9;
    const x1 = Math.cos(a) * 6;
    const y1 = Math.sin(a) * 6;
    const x2 = Math.cos(a) * (6 + len);
    const y2 = Math.sin(a) * (6 + len);
    const cx = (x1 + x2) / 2 + Math.cos(a + Math.PI / 2) * bend;
    const cy = (y1 + y2) / 2 + Math.sin(a + Math.PI / 2) * bend;
    return `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  });
  return (
    <motion.g
      transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
      initial={animate ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ delay: DRAW_SECONDS - 0.2, duration: 0.5 }}
    >
      {/* the cut: paper-coloured gap in the thread */}
      <circle r="7" fill="var(--paper)" />
      <circle r="7" fill="none" stroke="var(--brand)" strokeWidth="1.6" strokeDasharray="3 2.5" />
      {strands.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={i % 3 === 0 ? "var(--ink)" : "var(--brand)"} strokeWidth="1.3" strokeLinecap="round" />
      ))}
    </motion.g>
  );
}

export interface NetworkWeaveProps {
  data: WeaveData;
}

export default function NetworkWeave({ data }: NetworkWeaveProps) {
  const t = useT("marketing");
  const reduce = useReducedMotion();
  const animate = !reduce;
  const label =
    data.points.length > 0
      ? t("hero.figureLabel", { count: data.points.length })
      : t("hero.figureLabelNone");

  const draw = (delay: number) => ({
    initial: animate ? { pathLength: 0 } : false,
    animate: { pathLength: 1 },
    transition: { duration: DRAW_SECONDS, delay, ease: [0.22, 0.61, 0.36, 1] as [number, number, number, number] },
  });

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="img"
      aria-label={label}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {data.minor ? <motion.path d={data.minor} stroke="var(--ink-3)" strokeWidth="1" opacity="0.75" {...draw(0)} /> : null}
        {data.major ? <motion.path d={data.major} stroke="var(--ink)" strokeWidth="2.2" {...draw(0.15)} /> : null}
        {data.major ? (
          <motion.path
            d={data.major}
            stroke="var(--brand)"
            strokeWidth="0.9"
            strokeDasharray="1.5 7"
            initial={animate ? { opacity: 0 } : false}
            animate={{ opacity: 0.9 }}
            transition={{ delay: DRAW_SECONDS * 0.6, duration: 0.8 }}
          />
        ) : null}
        {data.flagged.map((f) => {
          const meta = SEGMENT_STATUS_META[f.status];
          const scaled = meta.dash
            ? meta.dash
                .split(" ")
                .map((n) => Number(n) * 0.8)
                .join(" ")
            : undefined;
          return (
            <path
              key={f.id}
              d={f.d}
              stroke={`var(${meta.cssVar})`}
              strokeWidth={meta.weight * 0.7}
              strokeDasharray={scaled}
              strokeLinecap="butt"
            />
          );
        })}
      </g>
      {data.points.map((p) => (
        <Fray key={p.id} p={p} animate={animate} />
      ))}
    </svg>
  );
}
