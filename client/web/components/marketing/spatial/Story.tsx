"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";

/* ---------- helpers ---------- */
function Scaled({ w, h, children }: { w: number; h: number; children: React.ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(Math.min(1, el.clientWidth / w)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={wrap} className="w-full" style={{ height: h * k }}>
      <div style={{ width: w, height: h, transform: `scale(${k})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

function Chip({ children, tone = "teal" }: { children: React.ReactNode; tone?: "teal" | "red" | "amber" | "blue" | "green" }) {
  const t = {
    teal: "bg-teal-400/15 text-teal-200 ring-teal-300/25",
    red: "bg-red-500/15 text-red-300 ring-red-400/30",
    amber: "bg-amber-400/15 text-amber-200 ring-amber-300/30",
    blue: "bg-sky-400/15 text-sky-200 ring-sky-300/30",
    green: "bg-emerald-400/15 text-emerald-200 ring-emerald-300/30",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${t}`}>{children}</span>;
}

/* ---------- scenes (all designed on a 520 x 400 canvas) ---------- */
function SceneSense() {
  const cols = 14;
  const rows = 7;
  const [h, setH] = useState<"24h" | "72h">("24h");
  useEffect(() => {
    const id = window.setInterval(() => setH((v) => (v === "24h" ? "72h" : "24h")), 2600);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="relative h-full w-full p-5">
      <div className="flex items-center justify-between">
        <div className="flex gap-2"><Chip tone="amber">SACHET · IMD</Chip><Chip tone="blue">ML risk score</Chip></div>
        <div className="flex rounded-full bg-white/5 p-0.5 text-[11px] font-semibold">
          {(["24h", "72h"] as const).map((x) => (
            <span key={x} className={`rounded-full px-3 py-1 transition-colors ${h === x ? "bg-teal-300 text-[#03201c]" : "text-white/50"}`}>{x}</span>
          ))}
        </div>
      </div>
      <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-2">
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: cols * rows }, (_, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const d = Math.hypot(c - 8, r - 3);
            const risk = Math.max(0, 1 - d / (h === "24h" ? 5.5 : 8));
            const col = risk > 0.66 ? "248,113,113" : risk > 0.33 ? "251,191,36" : risk > 0.08 ? "45,212,191" : "255,255,255";
            return (
              <span
                key={i}
                className="sp-heat aspect-square rounded-[4px]"
                style={{ background: `rgba(${col},${risk > 0.08 ? 0.25 + risk * 0.7 : 0.06})`, animationDelay: `${(c * 0.12 + r * 0.18) % 3}s`, transition: "background 0.8s" }}
              />
            );
          })}
        </div>
        <span aria-hidden className="sp-scan pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-teal-300/20 to-transparent" />
        <div className="sp-pop absolute left-[48%] top-[18%] rounded-xl bg-neutral-950/85 px-3 py-2 ring-1 ring-amber-300/40" style={{ animationDelay: "0.5s" }}>
          <p className="text-[11px] font-semibold text-amber-200">Heavy rainfall warning</p>
          <p className="text-[10.5px] text-white/55">Nagaon · Dima Hasao</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[["Government alerts", "SACHET / NDMA CAP feeds"], ["Terrain & slope", "scored per road segment"], ["Weather + ML", "24h and 72h horizons"]].map(([a, b], i) => (
          <div key={a} className="sp-pop rounded-xl border border-white/10 bg-white/[0.04] p-3" style={{ animationDelay: `${0.2 + i * 0.12}s` }}>
            <p className="text-[12px] font-semibold text-white">{a}</p>
            <p className="mt-0.5 text-[10.5px] leading-snug text-white/50">{b}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function SceneReport() {
  return (
    <div className="relative h-full w-full p-5">
      <div className="sp-pop flex gap-4 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
        <div className="relative h-[150px] w-[150px] shrink-0 overflow-hidden rounded-xl">
          <Image src="/images/card-landslide.jpg" alt="Landslide across a mountain road" fill sizes="150px" className="object-cover" />
          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-white/80">photo evidence</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5"><Chip tone="red">Critical</Chip><Chip>Landslide</Chip></div>
          <p className="sp-disp mt-2 text-[18px] font-semibold text-white">NH-27 · Jatinga</p>
          <ul className="mt-2 space-y-1 text-[11.5px] text-white/60">
            <li className="flex gap-2"><span className="text-teal-300">◎</span> GPS ±8 m, snapped to road 12 m away</li>
            <li className="flex gap-2"><span className="text-teal-300">◎</span> Debris across both lanes</li>
          </ul>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-black/25 p-4">
        <p className="sp-mono text-[10px] uppercase tracking-[0.18em] text-white/40">Delivery · weak signal</p>
        <div className="mt-4 flex items-center">
          {["Captured offline", "Queued on phone", "Synced to server"].map((t, i) => (
            <div key={t} className="flex flex-1 items-center last:flex-none">
              <div className="sp-pop flex flex-col items-center gap-2" style={{ animationDelay: `${0.4 + i * 0.9}s` }}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-300 text-[12px] font-bold text-[#03201c]">{i + 1}</span>
                <span className="w-[88px] text-center text-[11px] text-white/70">{t}</span>
              </div>
              {i < 2 && (
                <span className="mx-1 mb-6 h-[2px] flex-1 overflow-hidden rounded bg-white/10">
                  <span className="sp-bar block h-full bg-teal-300" style={{ animationDelay: `${0.7 + i * 0.9}s`, animationDuration: "0.9s" }} />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <p className="sp-pop mt-4 text-center text-[12px] text-white/50" style={{ animationDelay: "2.6s" }}>No bars? The report waits on the phone and sends itself.</p>
    </div>
  );
}

function SceneVerify() {
  const [done, setDone] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setDone(true), 3400);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 2400);
      setN(Math.round(91 * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const rows: [string, number, string][] = [
    ["Source authority", 0.9, "highest-authority supporting source"],
    ["Reporter reliability", 0.82, "Beta-prior track record"],
    ["Recency", 0.95, "exponential decay on evidence age"],
  ];
  return (
    <div className="relative h-full w-full p-5">
      <div className="flex items-center justify-between">
        <p className="sp-mono text-[10px] uppercase tracking-[0.18em] text-white/40">Confidence engine</p>
        <Chip tone={done ? "green" : "amber"}>{done ? "Confirmed" : "Pending review"}</Chip>
      </div>
      <div className="mt-4 flex items-center gap-6">
        <div className="relative flex h-[128px] w-[128px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 128 128" className="absolute inset-0" aria-hidden>
            <circle cx="64" cy="64" r="54" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="9" />
            <circle cx="64" cy="64" r="54" fill="none" stroke="#2dd4bf" strokeWidth="9" strokeLinecap="round" strokeDasharray={339} strokeDashoffset={339 * (1 - n / 100)} transform="rotate(-90 64 64)" />
          </svg>
          <div className="text-center"><p className="sp-disp text-[34px] font-bold leading-none text-white">{n}<span className="text-[16px] text-white/50">%</span></p><p className="mt-1 text-[10px] text-white/45">confidence</p></div>
        </div>
        <div className="flex-1 space-y-3">
          {rows.map(([l, v, hint], i) => (
            <div key={l}>
              <div className="flex justify-between text-[11.5px]"><span className="text-white/70">{l}</span><span className="sp-mono text-white/90">{Math.round(v * 100)}%</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="sp-bar h-full rounded-full bg-gradient-to-r from-teal-300 to-sky-300" style={{ width: `${v * 100}%`, animationDelay: `${i * 0.2}s` }} /></div>
              <p className="mt-0.5 text-[9.5px] text-white/35">{hint}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 text-[11.5px]">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><span className="text-white/55">Independent reports</span><p className="sp-disp mt-1 text-[20px] font-semibold text-white">3</p></div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><span className="text-white/55">Contradicting</span><p className="sp-disp mt-1 text-[20px] font-semibold text-white">0</p></div>
      </div>
      <div className="mt-4 flex items-center gap-2.5">
        <span className={`flex-1 rounded-xl py-2.5 text-center text-[12.5px] font-semibold transition-all duration-500 ${done ? "bg-emerald-400 text-[#03201c] shadow-[0_0_30px_-4px_rgba(52,211,153,0.9)]" : "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/40"}`}>{done ? "✓ Confirmed" : "Confirm"}</span>
        <span className="flex-1 rounded-xl bg-red-500/10 py-2.5 text-center text-[12.5px] font-semibold text-red-300 ring-1 ring-red-400/30">Reject</span>
      </div>
      {done && <p className="sp-pop mt-3 text-center text-[11.5px] text-teal-200">Reporter reliability prior ↑ · weights their next report higher</p>}
    </div>
  );
}

function SceneReroute() {
  return (
    <div className="relative h-full w-full p-5">
      <div className="flex items-center justify-between">
        <Chip tone="red">NH-27 · segment closed</Chip>
        <Chip>1 km buffer</Chip>
      </div>
      <svg viewBox="0 0 480 230" className="mt-3 w-full" aria-hidden>
        <defs>
          <filter id="rg"><feGaussianBlur stdDeviation="3" /></filter>
        </defs>
        {[[40, 150, 130, 60], [130, 60, 240, 110], [240, 110, 330, 40], [330, 40, 440, 90], [40, 150, 150, 200], [150, 200, 270, 190], [270, 190, 380, 205], [380, 205, 440, 90], [240, 110, 270, 190]].map((l, i) => (
          <line key={i} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" />
        ))}
        {/* blocked main road */}
        <path d="M40 150 L130 60 L240 110 L330 40 L440 90" fill="none" stroke="#f87171" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 7" opacity="0.85" />
        {/* alternative */}
        <path d="M40 150 L150 200 L270 190 L380 205 L440 90" fill="none" stroke="#2dd4bf" strokeWidth="5" opacity="0.5" filter="url(#rg)" pathLength={1} strokeDasharray="1" className="sp-draw" />
        <path d="M40 150 L150 200 L270 190 L380 205 L440 90" fill="none" stroke="#ecfeff" strokeWidth="2.4" strokeLinecap="round" pathLength={1} strokeDasharray="1" className="sp-draw" />
        <circle cx="240" cy="110" r="10" fill="none" stroke="#f87171" strokeWidth="1.5" className="sp-ring" />
        <circle cx="240" cy="110" r="22" fill="rgba(248,113,113,0.1)" stroke="rgba(248,113,113,0.5)" strokeDasharray="3 4" />
        <circle cx="240" cy="110" r="5.5" fill="#ef4444" stroke="#fff" strokeWidth="1.5" />
        {[[40, 150, "Guwahati"], [440, 90, "Aizawl"], [270, 190, "Dimapur"]].map(([x, y, t]) => (
          <g key={String(t)}><circle cx={Number(x)} cy={Number(y)} r="5" fill="#fff" /><text x={Number(x) + 9} y={Number(y) + 16} fontSize="11" fill="rgba(255,255,255,0.75)">{t as string}</text></g>
        ))}
        <circle r="5" fill="#fff" stroke="#14b899" strokeWidth="2.5">
          <animateMotion dur="5s" repeatCount="indefinite" path="M40 150 L150 200 L270 190 L380 205 L440 90" begin="1.2s" />
        </circle>
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2.5 text-[11.5px]">
        <div className="sp-pop rounded-xl border border-white/10 bg-white/[0.04] p-3" style={{ animationDelay: "0.8s" }}><p className="text-white/50">Closed segments</p><p className="sp-mono mt-1 text-[12px] text-red-300">speed → 1.0 km/h · rate → 0.01</p></div>
        <div className="sp-pop rounded-xl border border-white/10 bg-white/[0.04] p-3" style={{ animationDelay: "1.1s" }}><p className="text-white/50">Routing engine</p><p className="sp-mono mt-1 text-[12px] text-teal-200">OSRM edges synced · lowest hazard</p></div>
      </div>
    </div>
  );
}

function SceneDispatch() {
  const rows = [
    ["Shipment", "Medicines → Dima Hasao", "emergency"],
    ["Vehicle", "AS 01 AC 7823 · 16 t", "available"],
    ["Driver", "Rohit Baishya", "on roster"],
  ];
  return (
    <div className="relative h-full w-full p-5">
      <div className="space-y-2.5">
        {rows.map(([l, v, t], i) => (
          <div key={l} className="sp-pop flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5" style={{ animationDelay: `${i * 0.7}s` }}>
            <div><p className="text-[10px] uppercase tracking-widest text-white/40">{l}</p><p className="text-[13.5px] font-medium text-white">{v}</p></div>
            <Chip tone={i === 0 ? "red" : "green"}>{t}</Chip>
          </div>
        ))}
      </div>
      <div className="sp-pop mt-3.5 rounded-xl bg-gradient-to-r from-teal-300 to-teal-400 py-2.5 text-center text-[13px] font-semibold text-[#03201c] shadow-[0_0_40px_-6px_rgba(45,212,191,0.8)]" style={{ animationDelay: "2.2s" }}>Assign to driver</div>
      <div className="sp-pop relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-3" style={{ animationDelay: "2.9s" }}>
        <p className="sp-mono text-[10px] uppercase tracking-[0.18em] text-teal-300/80">Route computed · pushed to the driver&apos;s app</p>
        <svg viewBox="0 0 440 70" className="mt-2 w-full" aria-hidden>
          <path d="M10 52 C 80 52, 90 14, 170 18 S 300 56, 360 30 S 420 14, 430 14" fill="none" stroke="#2dd4bf" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="6 5" className="sp-flow" />
          <circle cx="10" cy="52" r="4" fill="#fff" /><circle cx="430" cy="14" r="4.5" fill="#2dd4bf" />
          <circle r="5" fill="#fff" stroke="#14b899" strokeWidth="2.5"><animateMotion dur="4s" repeatCount="indefinite" path="M10 52 C 80 52, 90 14, 170 18 S 300 56, 360 30 S 420 14, 430 14" begin="3s" /></circle>
        </svg>
        <p className="text-[11px] text-white/50">Live GPS trail streams back over the socket while the trip runs.</p>
      </div>
    </div>
  );
}

const STAGES = [
  { tag: "Sense", title: "A raindrop becomes a risk score.", body: "Alerts, weather and terrain scored on every road segment, 24 and 72 hours ahead.", scene: SceneSense },
  { tag: "Report", title: "A field officer reports in one tap.", body: "Photo, severity, GPS snapped to the road. No signal? It sends itself later.", scene: SceneReport },
  { tag: "Verify", title: "Trust is computed, not assumed.", body: "Source, reporter record and recency become one score. A rumour never closes a highway.", scene: SceneVerify },
  { tag: "Reroute", title: "The road closes. The route doesn't.", body: "Every touched segment is closed, the routing engine updates, a safer path appears.", scene: SceneReroute },
  { tag: "Dispatch", title: "Pair load, truck and driver. Done.", body: "Assign, and the route is computed and pushed to the driver's phone.", scene: SceneDispatch },
];
const N = STAGES.length;
const STEP_MS = 7000;

function Console({ idx, scene: Scene }: { idx: number; scene: React.ComponentType }) {
  return (
    <div className="sp-glass overflow-hidden rounded-[28px]" style={{ width: 520, height: 470 }}>
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        <span className="sp-mono ml-3 text-[10.5px] uppercase tracking-[0.2em] text-white/45">stage {String(idx + 1).padStart(2, "0")} · {STAGES[idx].tag}</span>
      </div>
      <div className="relative" style={{ height: 470 - 41 }}>
        <Scene />
      </div>
    </div>
  );
}

/**
 * Web workflow, drawn as an interactive pipeline instead of a scroll-pinned story:
 * a clickable rail that auto-plays while on screen, and a console that tilts toward the pointer.
 */
export function Story() {
  const ref = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const inView = useInView(ref, { margin: "-25% 0px -25% 0px" });
  const [idx, setIdx] = useState(0);
  const [hold, setHold] = useState(false);
  const run = inView && !hold && !reduce;

  useEffect(() => {
    if (!run) return;
    const id = window.setTimeout(() => setIdx((v) => (v + 1) % N), STEP_MS);
    return () => window.clearTimeout(id);
  }, [run, idx]);

  const onMove = (e: React.PointerEvent) => {
    const el = tilt.current;
    if (!el || reduce || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`);
    el.style.setProperty("--rx", `${-((e.clientY - r.top) / r.height - 0.5) * 7}deg`);
  };
  const onLeave = () => {
    tilt.current?.style.setProperty("--ry", "-5deg");
    tilt.current?.style.setProperty("--rx", "3deg");
    setHold(false);
  };
  const Scene = STAGES[idx].scene;

  return (
    <section id="story" ref={ref} className="sp-aurora sp-noise relative overflow-hidden py-20 lg:py-28">
      <div aria-hidden className="sp-grid-floor" />
      <div className="relative z-10 mx-auto max-w-[1180px] px-5 sm:px-8">
        <div className="text-center">
          <span className="sp-eyebrow"><span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> How it works</span>
          <h2 className="sp-title mx-auto mt-5 max-w-3xl text-[clamp(32px,4.2vw,56px)]">From a warning to a new route.</h2>
        </div>

        {/* pipeline rail */}
        <ol className="mt-12 flex items-start justify-between gap-1 overflow-x-auto px-3 pb-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Workflow stages">
          {STAGES.map((s, i) => {
            const state = i < idx ? "done" : i === idx ? "on" : "off";
            return (
              <li key={s.tag} className="flex min-w-[76px] flex-1 flex-col items-center last:flex-none sm:min-w-0">
                <div className="flex w-full items-center">
                  <button
                    role="tab"
                    aria-selected={i === idx}
                    onClick={() => setIdx(i)}
                    className={`group relative mx-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold transition-all duration-300 ${state === "on" ? "scale-110 border-teal-300 bg-teal-300 text-[#03201c] shadow-[0_0_28px_rgba(45,212,191,0.8)]" : state === "done" ? "border-teal-300/60 bg-teal-300/20 text-teal-200" : "border-white/20 bg-white/[0.04] text-white/45 hover:border-white/50 hover:text-white"}`}
                  >
                    {state === "done" ? "✓" : i + 1}
                    {state === "on" && <span aria-hidden className="sp-ring absolute inset-0 rounded-full border border-teal-300/60" />}
                  </button>
                  {i < N - 1 && (
                    <span aria-hidden className="relative mx-1 h-[2px] flex-1 overflow-hidden rounded bg-white/10">
                      <span
                        key={`${idx}-${i}`}
                        className="sp-fill absolute inset-0 origin-left bg-gradient-to-r from-teal-300 to-emerald-300"
                        style={i < idx ? { transform: "scaleX(1)", animation: "none" } : i === idx ? { animationDuration: `${STEP_MS}ms`, animationPlayState: run ? "running" : "paused" } : { transform: "scaleX(0)", animation: "none" }}
                      />
                    </span>
                  )}
                </div>
                <span className={`mt-2.5 text-[12.5px] font-medium transition-colors ${state === "on" ? "text-white" : "text-white/40"}`}>{s.tag}</span>
              </li>
            );
          })}
        </ol>

        {/* stage */}
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-14" onPointerEnter={() => setHold(true)} onPointerLeave={onLeave}>
          <div className="order-2 lg:order-1">
            <AnimatePresence mode="wait">
              <motion.div key={idx} initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
                <p className="sp-mono text-[12px] tracking-[0.2em] text-teal-300/80">{String(idx + 1).padStart(2, "0")} / {String(N).padStart(2, "0")} · {STAGES[idx].tag.toUpperCase()}</p>
                <h3 className="sp-disp mt-3 text-[clamp(26px,3vw,40px)] font-bold leading-[1.08] tracking-tight text-white">{STAGES[idx].title}</h3>
                <p className="mt-4 max-w-md text-[15.5px] leading-relaxed text-white/60">{STAGES[idx].body}</p>
              </motion.div>
            </AnimatePresence>
            <button onClick={() => setIdx((idx + 1) % N)} className="sp-btn-ghost mt-7 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-semibold">
              Next stage <span aria-hidden>→</span>
            </button>
          </div>

          <div className="order-1 mx-auto w-full min-w-0 max-w-[520px] lg:order-2" style={{ perspective: "1600px" }} onPointerMove={onMove}>
            <div
              ref={tilt}
              className="relative transition-transform duration-300 ease-out [transform-style:preserve-3d]"
              style={{ ["--ry" as string]: "-5deg", ["--rx" as string]: "3deg", transform: "rotateY(var(--ry)) rotateX(var(--rx))" }}
            >
              <div aria-hidden className="absolute -inset-6 -z-10 rounded-[40px] bg-teal-400/15 blur-3xl" />
              <AnimatePresence mode="wait">
                <motion.div key={idx} initial={reduce ? false : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? undefined : { opacity: 0 }} transition={{ duration: 0.3 }}>
                  <Scaled w={520} h={470}><Console idx={idx} scene={Scene} /></Scaled>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}