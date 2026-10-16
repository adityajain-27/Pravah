"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

function Card({ className = "", delay = 0, title, kicker, body, children }: { className?: string; delay?: number; title: string; kicker: string; body: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    el.style.setProperty("--mx", `${x}px`);
    el.style.setProperty("--my", `${y}px`);
    el.style.transform = `perspective(1100px) rotateY(${((x / r.width) - 0.5) * 5}deg) rotateX(${-((y / r.height) - 0.5) * 5}deg) translateZ(0)`;
  }
  function onLeave() {
    if (ref.current) ref.current.style.transform = "";
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      <div ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className="sp-card flex h-full flex-col p-6 sm:p-7">
        <p className="sp-mono text-[10.5px] uppercase tracking-[0.2em] text-teal-300/80">{kicker}</p>
        <h3 className="sp-disp mt-2 text-[22px] font-semibold leading-tight tracking-tight text-white sm:text-[24px]">{title}</h3>
        <p className="mt-2 max-w-[46ch] text-[14px] leading-relaxed text-white/55">{body}</p>
        <div className="relative mt-6 flex-1">{children}</div>
      </div>
    </motion.div>
  );
}

const TONE: Record<string, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 ring-red-400/30",
  HIGH: "bg-orange-400/15 text-orange-300 ring-orange-300/30",
  MEDIUM: "bg-amber-400/15 text-amber-200 ring-amber-300/30",
  LOW: "bg-sky-400/15 text-sky-200 ring-sky-300/30",
};
const EVENTS = [
  { t: "Landslide", w: "Dima Hasao", s: "CRITICAL" },
  { t: "Flood", w: "Nagaon", s: "HIGH" },
  { t: "Bridge damage", w: "Kohima", s: "MEDIUM" },
  { t: "Road damage", w: "West Jaintia Hills", s: "LOW" },
  { t: "Landslide", w: "Tawang", s: "HIGH" },
  { t: "Flood", w: "Dhemaji", s: "MEDIUM" },
];

function EventStream() {
  const reduce = useReducedMotion();
  const [start, setStart] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setStart((v) => v + 1), 2400);
    return () => window.clearInterval(id);
  }, [reduce]);
  const items = Array.from({ length: 4 }, (_, i) => ({ ...EVENTS[(start + i) % EVENTS.length], k: start + i }));
  return (
    <div>
      <div className="mb-4 grid grid-cols-5 gap-2 text-center">
        {[["Active disruptions", "3"], ["Live alerts", "3"], ["Awaiting review", "3"], ["Zones cut off", "1"], ["Fleet", "4"]].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-white/10 bg-white/[0.04] px-1.5 py-2.5">
            <p className="sp-disp text-[20px] font-bold text-white">{v}</p>
            <p className="mt-0.5 text-[9.5px] leading-tight text-white/45">{l}</p>
          </div>
        ))}
      </div>
      <div className="relative h-[216px] overflow-hidden">
        <AnimatePresence initial={false}>
          {items.map((e, i) => (
            <motion.div
              key={e.k}
              layout
              initial={{ opacity: 0, y: -36, scale: 0.96 }}
              animate={{ opacity: 1 - i * 0.12, y: i * 54, scale: 1 }}
              exit={{ opacity: 0, y: 4 * 54 }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
              className="absolute inset-x-0 top-0 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"
            >
              <div>
                <p className="text-[13.5px] font-medium text-white">{e.t}</p>
                <p className="text-[11px] text-white/45">{e.w} · active</p>
              </div>
              <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${TONE[e.s]}`}>{e.s}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Supply() {
  return (
    <div className="space-y-3">
      {[
        ["Dima Hasao", "Medicines · Emergency", "1.5 d", 14, "#f87171", "NO ROUTE IN"],
        ["Nagaon", "Food · Essential", "4.0 d", 40, "#fbbf24", "SHORTAGE"],
        ["Kohima", "Fuel · Essential", "9 d", 85, "#34d399", "OK"],
      ].map(([z, c, d, w, col, tag], i) => (
        <div key={z as string} className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
          <div className="flex items-center justify-between"><div><p className="text-[13px] font-medium text-white">{z}</p><p className="text-[10.5px] text-white/45">{c}</p></div><span className="rounded-md px-2 py-0.5 text-[9.5px] font-bold" style={{ color: col as string, background: `${col}22` }}>{tag}</span></div>
          <div className="mt-2.5 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><div className="sp-bar h-full rounded-full" style={{ width: `${w}%`, background: col as string, animationDelay: `${i * 0.15}s` }} /></div><span className="sp-mono text-[12px] text-white/80">{d} of stock</span></div>
        </div>
      ))}
      <p className="pt-1 text-[11px] text-white/35">Illustrative data. Also tracks passability from Guwahati to 125 district headquarters.</p>
    </div>
  );
}

function Trust() {
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-[110px] w-[110px] shrink-0">
        <svg viewBox="0 0 110 110" aria-hidden className="absolute inset-0 -rotate-90">
          <circle cx="55" cy="55" r="46" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="8" />
          <circle cx="55" cy="55" r="46" fill="none" stroke="#2dd4bf" strokeWidth="8" strokeLinecap="round" strokeDasharray="289" strokeDashoffset="52" className="sp-ring-fill" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="sp-disp text-[26px] font-bold text-white">82%</span><span className="text-[9.5px] text-white/45">reliability</span></div>
      </div>
      <div className="space-y-2 text-[12px]">
        <div className="flex gap-2"><span className="rounded-lg bg-emerald-400/15 px-3 py-1.5 font-semibold text-emerald-300 ring-1 ring-emerald-300/30">✓ Confirm</span><span className="rounded-lg bg-red-500/10 px-3 py-1.5 font-semibold text-red-300 ring-1 ring-red-400/30">✕ Reject</span></div>
        <p className="leading-snug text-white/45">Every decision moves the reporter&apos;s prior, so the next report weighs more or less.</p>
      </div>
    </div>
  );
}

function Typed() {
  const full = "Landslide on NH-13 between Bhalukpong and Bomdila";
  const [n, setN] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setN((v) => (v >= full.length + 24 ? 0 : v + 1)), 70);
    return () => window.clearInterval(id);
  }, [reduce]);
  const shown = reduce ? full : full.slice(0, Math.min(n, full.length));
  const done = reduce || n >= full.length;
  return (
    <div>
      <div className="sp-mono min-h-[78px] rounded-xl border border-white/10 bg-black/35 p-3.5 text-[12.5px] leading-relaxed text-teal-100">
        {shown}<span className="sp-blink ml-0.5 inline-block h-[14px] w-[7px] translate-y-[2px] bg-teal-300" />
      </div>
      <div className={`mt-3 flex flex-wrap gap-2 transition-all duration-500 ${done ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
        <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-[10.5px] font-semibold text-red-300 ring-1 ring-red-400/30">speed → 1.0 km/h</span>
        <span className="rounded-full bg-teal-400/15 px-2.5 py-1 text-[10.5px] font-semibold text-teal-200 ring-1 ring-teal-300/30">OSRM synced</span>
      </div>
    </div>
  );
}

function DispatchViz() {
  return (
    <div>
      <svg viewBox="0 0 300 110" className="w-full" aria-hidden>
        <path id="dpath" d="M12 88 C 60 88, 70 28, 130 34 S 220 94, 262 52 S 288 22, 290 20" fill="none" stroke="rgba(45,212,191,0.9)" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="6 5" className="sp-flow" />
        <circle cx="12" cy="88" r="5" fill="#fff" /><circle cx="290" cy="20" r="6" fill="#2dd4bf" /><circle cx="290" cy="20" r="6" fill="none" stroke="#2dd4bf" className="sp-ring" />
        <circle r="6" fill="#fff" stroke="#14b899" strokeWidth="3"><animateMotion dur="5s" repeatCount="indefinite" path="M12 88 C 60 88, 70 28, 130 34 S 220 94, 262 52 S 288 22, 290 20" /></circle>
      </svg>
      <div className="mt-2 flex flex-wrap gap-2 text-[10.5px]">
        {["Shipment", "Vehicle", "Driver"].map((t, i) => (<span key={t} className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-white/75 ring-1 ring-white/10">{i + 1}. {t}</span>))}
        <span className="rounded-full bg-teal-300/90 px-2.5 py-1 font-semibold text-[#03201c]">→ pushed to driver</span>
      </div>
    </div>
  );
}

function Automation() {
  const jobs = [
    ["SACHET CAP alerts", "NDMA feed ingestion & dedup · 7 NER states"],
    ["Disruption decay sweep", "exponential speed recovery on segments"],
    ["District connectivity matrix", "reachability index for district HQs"],
    ["Flood prediction", "batch ML risk scoring · 24h / 72h"],
  ];
  return (
    <ul className="space-y-2.5">
      {jobs.map(([t, s], i) => (
        <li key={t} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
          <div><p className="text-[13px] font-medium text-white">{t}</p><p className="text-[10.5px] text-white/45">{s}</p></div>
          <span className="flex items-center gap-2 text-[10.5px] font-semibold text-emerald-300"><span className="sp-blink h-2 w-2 rounded-full bg-emerald-400" style={{ animationDelay: `${i * 0.3}s` }} />running</span>
        </li>
      ))}
    </ul>
  );
}

function Ops() {
  const tabs = [
    { k: "Fleet", rows: [["AS 01 AC 7823", "truck · 16 t", "ON TRIP", "#38bdf8"], ["AS 06 BD 1190", "mini truck · 7 t", "AVAILABLE", "#34d399"], ["ML 05 C 0912", "pickup · 3 t", "MAINTENANCE", "#fbbf24"]] },
    { k: "Shipments", rows: [["Medicines → Dima Hasao", "emergency", "PENDING", "#f87171"], ["Food → Nagaon", "essential", "PENDING", "#fbbf24"], ["Fuel → Kohima", "essential", "ASSIGNED", "#34d399"]] },
    { k: "Staff", rows: [["Driver account", "created by admin only", "ROLE", "#2dd4bf"], ["Field officer account", "created by admin only", "ROLE", "#2dd4bf"], ["Self-registration", "can never grant these", "BLOCKED", "#f87171"]] },
  ];
  const [t, setT] = useState(0);
  const cur = tabs[t];
  return (
    <div>
      <div className="mb-3 flex gap-1.5 rounded-full bg-white/[0.05] p-1">
        {tabs.map((x, i) => (
          <button key={x.k} type="button" onClick={() => setT(i)} className={`relative flex-1 rounded-full py-1.5 text-[12px] font-semibold transition-colors ${i === t ? "text-[#03201c]" : "text-white/55 hover:text-white"}`}>
            {i === t && <motion.span layoutId="ops-pill" className="absolute inset-0 rounded-full bg-teal-300" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
            <span className="relative">{x.k}</span>
          </button>
        ))}
      </div>
      <div key={cur.k} className="space-y-2">
        {cur.rows.map(([a, b, c, col], i) => (
          <div key={a} className="sp-pop flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5" style={{ animationDelay: `${i * 0.08}s` }}>
            <div><p className="text-[13px] font-medium text-white">{a}</p><p className="text-[10.5px] text-white/45">{b}</p></div>
            <span className="rounded-md px-2 py-0.5 text-[9.5px] font-bold" style={{ color: col, background: `${col}22` }}>{c}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Capabilities() {
  return (
    <section id="platform" className="sp-aurora sp-noise relative overflow-hidden py-24 lg:py-32">
      <div className="relative z-10 mx-auto max-w-[1280px] px-5 sm:px-8">
        <span className="sp-eyebrow"><span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> The command platform</span>
        <h2 className="sp-title mt-5 max-w-3xl text-[clamp(34px,4.6vw,64px)]">One live surface for the whole operation.</h2>

        <div className="mt-14 grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7" title="Command center" kicker="01 · Live picture" body="Disruptions, alerts and field reports on one map, with a live event stream and the numbers that matter at a glance."><EventStream /></Card>
          <Card className="lg:col-span-5" delay={0.08} title="Situational awareness" kicker="02 · Where supply runs out" body="Which zones are running low on stock, which are cut off, and which corridors are causing it."><Supply /></Card>
          <Card className="lg:col-span-4" delay={0.04} title="Verification queue" kicker="03 · Trust engine" body="Confirm or reject field reports. Each decision tunes how much the system believes that reporter next time."><Trust /></Card>
          <Card className="lg:col-span-4" delay={0.1} title="Disruption logging" kicker="04 · Corridor control" body="Describe a closure in plain words. PRAVAH finds the touched segments and updates the routing engine."><Typed /></Card>
          <Card className="lg:col-span-4" delay={0.16} title="Dispatch & live trips" kicker="05 · Last mile" body="Pair a shipment with a vehicle and driver. The route is computed and pushed to their phone."><DispatchViz /></Card>
          <Card className="lg:col-span-6" delay={0.04} title="Always-on automation" kicker="06 · Background intelligence" body="Scheduled jobs keep the picture fresh without anyone pressing a button."><Automation /></Card>
          <Card className="lg:col-span-6" delay={0.1} title="Fleet, shipments, staff" kicker="07 · The roster" body="Register trucks, create shipments, and issue driver or field-officer accounts, with access gated by role."><Ops /></Card>
        </div>

        <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.7 }} className="sp-glass mt-5 flex flex-col items-start justify-between gap-5 rounded-[28px] p-6 sm:flex-row sm:items-center sm:p-7">
          <div>
            <p className="sp-disp text-[20px] font-semibold text-white">Role-aware by design.</p>
            <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-white/55">Each role only sees the pages it can open. Jump anywhere with the command palette.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[12.5px] font-semibold">
            {["Admin", "Field officer", "Driver"].map((r) => (<span key={r} className="rounded-full bg-white/[0.07] px-3.5 py-1.5 text-white/85 ring-1 ring-white/12">{r}</span>))}
            <span className="sp-mono flex items-center gap-1.5 rounded-lg bg-black/40 px-3 py-1.5 text-white/70 ring-1 ring-white/12"><kbd className="rounded bg-white/10 px-1.5">Ctrl</kbd><kbd className="rounded bg-white/10 px-1.5">K</kbd></span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}