"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { NE_STATES, NE_VIEWBOX, project, smoothPath } from "@/lib/neMap";

/**
 * Hero visual: the web command center, drawn in code (no screenshots).
 * A scenario loops: truck on the trunk route -> landslide flagged -> reroute drawn.
 * The whole card tilts toward the pointer on desktop.
 */
const TRUNK: [number, number][] = [project(91.7, 26.15), project(92.8, 25.55), project(93.3, 25.65), project(94.1, 25.67)];
const DETOUR: [number, number][] = [project(92.8, 25.55), project(93.0, 26.0), project(93.75, 25.9), project(94.1, 25.67)];
const HIT = project(93.1, 25.62);

const EVENTS = [
  { c: "bg-amber-400", t: "Heavy rain · Dima Hasao", s: "report" },
  { c: "bg-red-400", t: "Landslide flagged · NH-29", s: "verified" },
  { c: "bg-teal-300", t: "Convoy rerouted · 3 trucks", s: "done" },
];

export function HeroConsole() {
  const reduce = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const s = reduce ? 2 : step;

  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setStep((v) => (v + 1) % 4), 2600);
    return () => window.clearInterval(id);
  }, [reduce]);

  const onMove = (e: React.PointerEvent) => {
    const el = stage.current;
    if (!el || reduce || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`);
  };
  const onLeave = () => {
    stage.current?.style.setProperty("--ry", "-8deg");
    stage.current?.style.setProperty("--rx", "4deg");
  };

  const blocked = s >= 1;
  const rerouted = s >= 2;

  return (
    <div className="relative mx-auto w-full max-w-[560px] [perspective:1400px]" onPointerMove={onMove} onPointerLeave={onLeave}>
      <div aria-hidden className="absolute inset-x-10 -bottom-6 h-24 rounded-full bg-teal-400/25 blur-3xl" />
      <div
        ref={stage}
        className="relative rounded-2xl border border-white/15 bg-neutral-950/70 shadow-[0_40px_90px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 ease-out [transform-style:preserve-3d]"
        style={{ ["--ry" as string]: "-8deg", ["--rx" as string]: "4deg", transform: "rotateY(var(--ry)) rotateX(var(--rx))" }}
      >
        {/* window chrome */}
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          <span className="ml-3 rounded-md bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10.5px] text-white/50">pravah / command-center</span>
          <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-teal-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-300" /> LIVE
          </span>
        </div>

        <div className="grid grid-cols-5 gap-3 p-3">
          {/* map */}
          <div className="relative col-span-3 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent">
            <svg viewBox={NE_VIEWBOX} className="h-full w-full" role="img" aria-label="North East map with a truck route being rerouted around a landslide">
              <g fill="rgba(45,212,191,0.10)" stroke="rgba(153,246,228,0.35)" strokeWidth="0.6">
                {NE_STATES.map((st) => (
                  <path key={st.id} d={st.d} />
                ))}
              </g>
              <path d={smoothPath(TRUNK)} fill="none" strokeWidth="2.2" strokeLinecap="round" stroke={blocked ? "#f87171" : "#2dd4bf"} strokeDasharray={blocked ? "3 4" : undefined} style={{ transition: "stroke .5s" }} />
              <path d={smoothPath(DETOUR)} fill="none" stroke="#5eead4" strokeWidth="2.2" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={rerouted ? 0 : 1} style={{ transition: "stroke-dashoffset 1.2s ease", filter: "drop-shadow(0 0 3px #2dd4bf)" }} />
              {blocked && (
                <g transform={`translate(${HIT[0]} ${HIT[1]})`}>
                  <circle r="9" fill="#f87171" opacity=".25" className="animate-ping" style={{ transformOrigin: "center", transformBox: "fill-box" }} />
                  <circle r="3.6" fill="#f87171" stroke="#fff" strokeWidth="1" />
                </g>
              )}
              <circle r="3.2" fill="#fff" stroke="#2dd4bf" strokeWidth="1.4">
                <animateMotion key={rerouted ? "d" : "t"} dur="4s" repeatCount="indefinite" path={smoothPath(rerouted ? DETOUR : TRUNK)} />
              </circle>
            </svg>
            <span className="absolute left-2 top-2 rounded-md bg-black/40 px-1.5 py-0.5 font-mono text-[9.5px] text-white/60">Assam · Nagaland</span>
          </div>

          {/* side widgets */}
          <div className="col-span-2 flex flex-col gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
              <p className="text-[9.5px] uppercase tracking-wider text-white/45">Corridor status</p>
              <p className={`mt-1 text-[15px] font-semibold transition-colors ${rerouted ? "text-teal-300" : blocked ? "text-red-400" : "text-emerald-300"}`}>
                {rerouted ? "Rerouted" : blocked ? "Impassable" : "Open"}
              </p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full rounded-full transition-all duration-700 ${blocked && !rerouted ? "bg-red-400" : "bg-teal-300"}`} style={{ width: rerouted ? "92%" : blocked ? "18%" : "74%" }} />
              </div>
            </div>
            <div className="flex-1 space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
              <p className="text-[9.5px] uppercase tracking-wider text-white/45">Event stream</p>
              {EVENTS.map((e, i) => (
                <div key={e.t} className={`flex items-center gap-2 text-[10.5px] text-white/80 transition-all duration-500 ${i < s ? "translate-x-0 opacity-100" : "translate-x-2 opacity-20"}`}>
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.c}`} />
                  <span className="truncate">{e.t}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* floating chips, pushed forward in 3D */}
        <div className="absolute -left-5 bottom-10 hidden rounded-xl border border-white/15 bg-neutral-900/90 px-3 py-2 shadow-xl backdrop-blur sm:block" style={{ transform: "translateZ(60px)" }}>
          <p className="text-[9.5px] uppercase tracking-wider text-white/45">Landslide risk</p>
          <p className="text-[18px] font-bold text-amber-300 tabular-nums">{blocked ? "91%" : "64%"}</p>
        </div>
        <div className="absolute -right-4 -top-5 hidden rounded-xl border border-teal-300/30 bg-neutral-900/90 px-3 py-2 shadow-xl backdrop-blur sm:block" style={{ transform: "translateZ(80px)" }}>
          <p className="text-[9.5px] uppercase tracking-wider text-white/45">Trucks moving</p>
          <p className="text-[18px] font-bold text-teal-300 tabular-nums">128</p>
        </div>
      </div>
    </div>
  );
}