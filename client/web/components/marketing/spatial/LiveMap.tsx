"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useInView, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { NE_STATES, NE_VIEWBOX, project, smoothPath } from "@/lib/neMap";
import { IconCloudRain, IconRoute, IconTriangleAlert } from "../icons";

const VB = NE_VIEWBOX.split(" ").map(Number); // x y w h
const pct = (p: [number, number]) => ({ left: `${((p[0] - VB[0]) / VB[2]) * 100}%`, top: `${((p[1] - VB[1]) / VB[3]) * 100}%` });

const P = {
  guwahati: project(91.75, 26.18),
  nagaon: project(92.68, 26.35),
  lumding: project(93.17, 25.75),
  jatinga: project(93.02, 25.17),
  silchar: project(92.8, 24.83),
  aizawl: project(92.72, 23.73),
  dimapur: project(93.73, 25.9),
  kohima: project(94.1, 25.67),
  imphal: project(93.94, 24.82),
  chura: project(93.67, 24.33),
  shillong: project(91.88, 25.57),
  agartala: project(91.28, 23.83),
  itanagar: project(93.6, 27.1),
  gangtok: project(88.61, 27.33),
  dibrugarh: project(94.9, 27.48),
  tezpur: project(92.8, 26.63),
  jowai: project(90.5, 25.55),
};

const TRUNK = smoothPath([P.guwahati, project(92.2, 26.3), P.nagaon, project(92.95, 26.0), P.lumding]);
const BLOCKED = smoothPath([P.lumding, project(93.12, 25.45), P.jatinga, project(92.9, 25.0), P.silchar, project(92.75, 24.3), P.aizawl]);
const REROUTE = smoothPath([P.lumding, project(93.45, 25.85), P.dimapur, P.kohima, project(94.05, 25.2), P.imphal, P.chura, project(93.2, 23.95), P.aizawl]);

const CITIES: { n: string; p: [number, number]; dx?: number; dy?: number; anchor?: "start" | "end" }[] = [
  { n: "Guwahati", p: P.guwahati, dx: -2.2, dy: 4.4, anchor: "end" },
  { n: "Shillong", p: P.shillong, dx: -2, dy: 4, anchor: "end" },
  { n: "Dimapur", p: P.dimapur, dx: 2.2, dy: -2 },
  { n: "Kohima", p: P.kohima, dx: 2.4, dy: 1.4 },
  { n: "Imphal", p: P.imphal, dx: 2.4, dy: 1.6 },
  { n: "Aizawl", p: P.aizawl, dx: 2.4, dy: 1.4 },
  { n: "Agartala", p: P.agartala, dx: -2.2, dy: 1.4, anchor: "end" },
  { n: "Itanagar", p: P.itanagar, dx: 2.2, dy: 1.4 },
  { n: "Gangtok", p: P.gangtok, dx: 2.2, dy: -1.6 },
];

const TOTAL = 13000;
const T = { alert: 2600, draw: 4800, drawEnd: 6000 };

export function LiveMap() {
  const reduce = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const inView = useInView(stage, { margin: "-15% 0px" });
  const [phase, setPhase] = useState(0);
  const trunkEl = useRef<SVGPathElement>(null);
  const rerouteEl = useRef<SVGPathElement>(null);
  const truck = useRef<SVGGElement>(null);

  const tilt = useSpring(78, { stiffness: 60, damping: 16 });
  const yaw = useSpring(-14, { stiffness: 60, damping: 16 });
  const tiltV = useTransform(tilt, (v) => `${v}deg`);
  const yawV = useTransform(yaw, (v) => `${v}deg`);

  useEffect(() => {
    tilt.set(inView ? 46 : 78);
    yaw.set(inView ? -10 : -14);
  }, [inView, tilt, yaw]);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !stage.current) return;
    const r = stage.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    tilt.set(46 - y * 14);
    yaw.set(-10 + x * 16);
  }
  function onLeave() {
    tilt.set(46);
    yaw.set(-10);
  }

  // Scenario timeline: drive -> landslide confirmed -> reroute drawn -> truck takes the new route.
  useEffect(() => {
    if (reduce) {
      const id = window.setTimeout(() => setPhase(3), 0);
      return () => window.clearTimeout(id);
    }
    if (!inView) return;
    let raf = 0;
    let start = performance.now();
    let last = -1;
    const at = (el: SVGPathElement | null, t: number) => {
      if (!el) return null;
      return el.getPointAtLength(el.getTotalLength() * Math.min(1, Math.max(0, t)));
    };
    const loop = (now: number) => {
      let e = now - start;
      if (e > TOTAL) {
        start = now;
        e = 0;
      }
      const ph = e < T.alert ? 0 : e < T.draw ? 1 : e < T.drawEnd ? 2 : 3;
      if (ph !== last) {
        last = ph;
        setPhase(ph);
      }
      let pt: DOMPoint | null = null;
      if (e < T.drawEnd + 0) {
        pt = at(trunkEl.current, e / T.drawEnd);
      } else {
        pt = at(rerouteEl.current, (e - T.drawEnd) / (TOTAL - T.drawEnd - 800));
      }
      if (pt && truck.current) truck.current.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduce]);

  const layers = useMemo(() => Array.from({ length: 9 }, (_, i) => 9 - i), []);
  const ne = NE_STATES.filter((s) => s.id !== "wb");
  const wb = NE_STATES.find((s) => s.id === "wb");

  const pinStyle = (p: [number, number]) => ({
    ...pct(p),
    transform: "translate(-50%, -100%)",
  });
  const billboard = {
    transform: "rotateZ(calc(var(--yaw) * -1)) rotateX(calc(var(--tilt) * -1))",
    transformOrigin: "50% 100%",
  } as const;

  const lsRed = phase >= 1;

  return (
    <section id="live" className="sp-aurora sp-noise relative overflow-hidden py-24 lg:py-32">
      <div aria-hidden className="sp-grid-floor" />
      <div className="relative z-10 mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <span className="sp-eyebrow">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> Live picture
          </span>
          <h2 className="sp-title mt-5 text-[clamp(34px,4.4vw,60px)]">Eight states. One live picture.</h2>
          <p className="mt-5 text-[16px] leading-relaxed text-white/60">
            Every confirmed landslide, flood and washed-out bridge across the North East lands on one map. When a road
            closes, trucks headed through it are rerouted before they reach the stop.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {["8 states", "5 incident types", "Live rain radar", "Works offline"].map((c) => (
              <span key={c} className="sp-glass rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-white/85">
                {c}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-10 grid items-center gap-8 lg:grid-cols-[1.9fr_1fr]">
          {/* 3D map plane */}
          <div ref={stage} onPointerMove={onMove} onPointerLeave={onLeave} className="relative mx-auto w-full max-w-[980px]" style={{ perspective: "1500px" }}>
            <div aria-hidden className="absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-400/20 blur-[90px]" />

            {/* HUD banner (flat, not tilted) */}
            <div className="relative z-30 mb-3 min-h-[8px] w-full space-y-2 sm:absolute sm:left-0 sm:top-0 sm:mb-0 sm:w-[min(300px,70%)]">
              {phase >= 1 && (
                <div key="a" className="sp-pop sp-glass rounded-2xl border-red-400/40 p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-300">
                      <IconTriangleAlert className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Landslide confirmed · NH-27, Jatinga</p>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-white/60">Segment marked impassable.</p>
                    </div>
                  </div>
                </div>
              )}
              {phase >= 2 && (
                <div key="b" className="sp-pop sp-glass rounded-2xl border-teal-300/40 p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-teal-300">
                      <IconRoute className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Rerouted via Dimapur · Kohima</p>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-white/60">Lowest-hazard option pushed to the driver.</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <motion.div
              className="relative mx-auto -mt-6 aspect-[214/192] w-full"
              style={{
                transformStyle: "preserve-3d",
                transform: "rotateX(var(--tilt)) rotateZ(var(--yaw))",
                ["--tilt" as string]: tiltV,
                ["--yaw" as string]: yawV,
              }}
            >
              <svg viewBox={NE_VIEWBOX} className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label="Map of North East India with a live landslide and reroute scenario">
                <defs>
                  <linearGradient id="ne-top" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#1b8f80" stopOpacity="0.95" />
                    <stop offset="1" stopColor="#0c4a55" stopOpacity="0.95" />
                  </linearGradient>
                  <filter id="ne-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="1.2" />
                  </filter>
                </defs>

                {/* floor grid */}
                {Array.from({ length: 13 }, (_, i) => (
                  <line key={`h${i}`} x1={VB[0]} x2={VB[0] + VB[2]} y1={VB[1] + (i * VB[3]) / 12} y2={VB[1] + (i * VB[3]) / 12} stroke="rgba(94,234,212,0.08)" strokeWidth="0.3" />
                ))}
                {Array.from({ length: 13 }, (_, i) => (
                  <line key={`v${i}`} y1={VB[1]} y2={VB[1] + VB[3]} x1={VB[0] + (i * VB[2]) / 12} x2={VB[0] + (i * VB[2]) / 12} stroke="rgba(94,234,212,0.08)" strokeWidth="0.3" />
                ))}

                {wb && <path d={wb.d} fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.10)" strokeWidth="0.3" />}

                {/* extruded slab */}
                {layers.map((i) => (
                  <g key={i} transform={`translate(0 ${i * 0.9})`} fill={i > 7 ? "#031a1a" : "#06403f"} stroke="#0b6f66" strokeWidth="0.25" opacity={i > 7 ? 0.9 : 1}>
                    {ne.map((s) => (
                      <path key={s.id} d={s.d} />
                    ))}
                  </g>
                ))}
                {ne.map((s) => (
                  <path key={s.id} d={s.d} fill="url(#ne-top)" stroke="rgba(153,246,228,0.75)" strokeWidth="0.5" strokeLinejoin="round" />
                ))}

                {/* state names */}
                {ne.map((s) => (
                  <text key={`t-${s.id}`} x={s.cx} y={s.cy} textAnchor="middle" fontSize="3.4" letterSpacing="0.4" fill="rgba(255,255,255,0.38)" style={{ textTransform: "uppercase" }}>
                    {s.id === "ar" ? "Arunachal" : s.id === "as" ? "Assam" : s.id === "ml" ? "Meghalaya" : s.id === "nl" ? "" : s.id === "mn" ? "" : s.id === "mz" ? "Mizoram" : s.id === "tr" ? "" : "Sikkim"}
                  </text>
                ))}

                {/* routes */}
                <g fill="none" strokeLinecap="round">
                  <path ref={trunkEl} d={TRUNK} stroke="#5eead4" strokeWidth="1.6" strokeDasharray="4 3" className="sp-flow" filter="url(#ne-glow)" opacity="0.5" />
                  <path d={TRUNK} stroke="#99f6e4" strokeWidth="0.8" strokeDasharray="4 3" className="sp-flow" />
                  <path
                    d={BLOCKED}
                    stroke={lsRed ? "#f87171" : "#5eead4"}
                    strokeWidth={lsRed ? 0.9 : 0.8}
                    strokeDasharray={lsRed ? "1.2 2.4" : "4 3"}
                    className={lsRed ? "" : "sp-flow"}
                    opacity={lsRed ? 0.85 : 1}
                    style={{ transition: "stroke 0.4s" }}
                  />
                  <motion.path
                    d={REROUTE}
                    stroke="#2dd4bf"
                    strokeWidth="1.6"
                    filter="url(#ne-glow)"
                    initial={false}
                    animate={{ pathLength: phase >= 2 ? 1 : 0, opacity: phase >= 2 ? 0.55 : 0 }}
                    transition={{ duration: 1.2, ease: "easeInOut" }}
                  />
                  <motion.path
                    ref={rerouteEl}
                    d={REROUTE}
                    stroke="#ecfeff"
                    strokeWidth="0.9"
                    initial={false}
                    animate={{ pathLength: phase >= 2 ? 1 : 0, opacity: phase >= 2 ? 1 : 0 }}
                    transition={{ duration: 1.2, ease: "easeInOut" }}
                  />
                </g>

                {/* cities */}
                {CITIES.map((c) => (
                  <g key={c.n}>
                    <circle cx={c.p[0]} cy={c.p[1]} r="1" fill="#ecfeff" />
                    <text x={c.p[0] + (c.dx ?? 2)} y={c.p[1] + (c.dy ?? 1)} textAnchor={c.anchor ?? "start"} fontSize="3.4" fill="rgba(255,255,255,0.8)">
                      {c.n}
                    </text>
                  </g>
                ))}

                {/* truck */}
                <g ref={truck} transform={`translate(${P.guwahati[0]} ${P.guwahati[1]})`}>
                  <circle r="3.2" fill="rgba(45,212,191,0.25)" />
                  <circle r="1.8" fill="#fff" stroke="#14b899" strokeWidth="0.9" />
                </g>
              </svg>

              {/* standing pins */}
              {[
                { p: P.jatinga, icon: IconTriangleAlert, color: lsRed ? "#ef4444" : "#f59e0b", label: lsRed ? "Landslide · confirmed" : "Slope risk rising", big: true },
                { p: P.dibrugarh, icon: IconCloudRain, color: "#38bdf8", label: "Flood watch" },
                { p: P.tezpur, icon: IconRoute, color: "#fb923c", label: "Bridge damage" },
                { p: P.jowai, icon: IconRoute, color: "#f59e0b", label: "Road damage" },
              ].map((pin) => {
                const Icon = pin.icon;
                return (
                  <div key={pin.label} className="absolute z-20" style={pinStyle(pin.p)}>
                    <div style={billboard} className="flex flex-col items-center">
                      <span className="sp-glass mb-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold text-white sm:text-[11px]">{pin.label}</span>
                      <span className="relative flex items-center justify-center">
                        <span className="sp-ring absolute h-9 w-9 rounded-full" style={{ background: pin.color, opacity: 0.4 }} />
                        <span className={`relative flex items-center justify-center rounded-full text-white shadow-lg ring-2 ring-white ${pin.big ? "h-9 w-9" : "h-7 w-7"}`} style={{ background: pin.color, transition: "background 0.4s" }}>
                          <Icon className={pin.big ? "h-4 w-4" : "h-3.5 w-3.5"} />
                        </span>
                        <span className="absolute left-1/2 top-full h-4 w-px -translate-x-1/2" style={{ background: `linear-gradient(${pin.color}, transparent)` }} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </motion.div>
            <p className="mt-3 text-center text-[11.5px] text-white/35">Illustrative scenario. Outlines: @svg-maps/india, CC BY 4.0.</p>
          </div>

          {/* phone + feed */}
          <div className="relative mx-auto flex w-full max-w-[440px] flex-col items-center gap-5">
            <div className="sp-glass w-full rounded-3xl p-5">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-300">What just happened</p>
              <ol className="mt-4 space-y-3.5">
                {[
                  { on: phase >= 0, t: "Rain warning and slope model flag NH-27 near Jatinga." },
                  { on: phase >= 1, t: "A field officer reports a landslide. The command center confirms it." },
                  { on: phase >= 2, t: "The segment is closed and a safer route is computed." },
                  { on: phase >= 3, t: "The driver's app shows the new route. The truck never reaches the block." },
                ].map((s, i) => (
                  <li key={i} className={`flex gap-3 text-[13px] leading-snug transition-all duration-500 ${s.on ? "text-white/90" : "text-white/25"}`}>
                    <span className={`mt-1 h-2 w-2 shrink-0 rounded-full transition-all duration-500 ${s.on ? "bg-teal-300 shadow-[0_0_10px_rgba(94,234,212,0.9)]" : "bg-white/20"}`} />
                    {s.t}
                  </li>
                ))}
              </ol>
            </div>
            <div className="grid w-full grid-cols-2 gap-3">
              {[["Buffer", "1 km around a confirmed disruption finds every route it touches"], ["Segments", "6 lakh road segments tracked as open, at risk or impassable"]].map(([a, b]) => (
                <div key={a} className="sp-glass rounded-2xl p-4">
                  <p className="sp-mono text-[10px] uppercase tracking-[0.18em] text-teal-300/80">{a}</p>
                  <p className="mt-1.5 text-[12px] leading-snug text-white/65">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}