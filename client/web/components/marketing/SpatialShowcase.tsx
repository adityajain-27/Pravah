"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { PhoneFrame } from "./PhoneFrame";

type Step = {
  tag: string;
  title: string;
  body: string;
  src: string;
  alt: string;
  glow: string;
  chips: { k: string; v: string }[];
};

const STEPS: Step[] = [
  {
    tag: "Driver cockpit",
    title: "The whole run on one screen.",
    body: "Active trip, ETA, a swipe to confirm arrival and a one-tap delay report. If the signal drops, GPS pings queue on the phone and sync on their own.",
    src: "/images/app/driver-home.webp",
    alt: "Driver home screen with an in-transit trip, Navigate button and swipe to confirm arrival",
    glow: "rgba(45,212,191,0.40)",
    chips: [
      { k: "Offline-first", v: "pings queue locally" },
      { k: "One swipe", v: "confirm arrival" },
    ],
  },
  {
    tag: "Navigation HUD",
    title: "Turn-by-turn that knows about landslides.",
    body: "A dark, glanceable navigation view with the route glowing under live hazards, an off-route banner with one-tap recalculate, and daylight left before sunset.",
    src: "/images/app/nav-day.webp",
    alt: "Navigation HUD with route, hazard marker, off-route banner and daylight remaining",
    glow: "rgba(56,189,248,0.38)",
    chips: [
      { k: "Hazard-aware", v: "route risk shown" },
      { k: "Daylight", v: "hours of light left" },
    ],
  },
  {
    tag: "Live map",
    title: "Rain, risk and closures, as they happen.",
    body: "Confirmed disruptions on a live map with a rain-radar overlay, weather chip, and filters. Tap any incident for severity, status and a photo from the ground.",
    src: "/images/app/map-landslide.webp",
    alt: "Live map with a confirmed critical landslide and rain overlay",
    glow: "rgba(248,113,113,0.38)",
    chips: [
      { k: "Rain radar", v: "live overlay" },
      { k: "Confirmed", v: "severity: critical" },
    ],
  },
  {
    tag: "Report",
    title: "Report a disruption in twenty seconds.",
    body: "Pick what you are seeing, set severity, snap a photo. GPS is attached automatically, and you can pin the real location if you are not at the incident.",
    src: "/images/app/report-type.webp",
    alt: "Report a disruption screen with Landslide, Flood, Road Damage, Bridge Damage and Congestion",
    glow: "rgba(251,191,36,0.36)",
    chips: [
      { k: "Photo + GPS", v: "attached for you" },
      { k: "Pin on map", v: "street or satellite" },
    ],
  },
  {
    tag: "Field officer",
    title: "Reports that earn trust.",
    body: "Every report moves from Sent to Under review to Confirmed by the command center, and only then goes live on the map. Officers see exactly where theirs stands.",
    src: "/images/app/officer-home.webp",
    alt: "Field officer home with report counts and a report timeline",
    glow: "rgba(129,140,248,0.40)",
    chips: [
      { k: "Verified", v: "by command center" },
      { k: "Timeline", v: "sent → confirmed" },
    ],
  },
];

const N = STEPS.length;

export function SpatialShowcase() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setIdx(Math.max(0, Math.min(N - 1, Math.floor(v * N * 0.999))));
  });

  const ryRaw = useTransform(scrollYProgress, [0, 0.2, 0.4, 0.6, 0.8, 1], [-22, 16, -16, 16, -16, 0]);
  const ry = useSpring(ryRaw, { stiffness: 70, damping: 18 });
  const ringRot = useTransform(scrollYProgress, [0, 1], [0, 220]);
  const ringRotRev = useTransform(scrollYProgress, [0, 1], [0, -160]);
  const step = STEPS[idx];

  return (
    <section id="app" className="relative">
      {/* Desktop: pinned, scroll-driven */}
      <div ref={ref} className="relative hidden lg:block" style={{ height: `${N * 80 + 100}vh` }}>
        <div className="spatial-bg sticky top-0 h-screen overflow-hidden">
          <div aria-hidden className="grid-floor" />
          <div className="relative z-10 mx-auto grid h-full max-w-[1280px] grid-cols-[1fr_auto_1fr] items-center gap-10 px-8 xl:gap-16">
            {/* copy */}
            <div className="min-w-0">
              <span className="spatial-eyebrow">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> Inside the app
              </span>
              <AnimatePresence mode="wait">
                <motion.div
                  key={idx}
                  initial={reduce ? false : { opacity: 0, y: 22, filter: "blur(8px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={reduce ? undefined : { opacity: 0, y: -16, filter: "blur(6px)" }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-5"
                >
                  <p className="font-mono text-[12px] tracking-widest text-teal-300/80">
                    {String(idx + 1).padStart(2, "0")} / {String(N).padStart(2, "0")} · {step.tag.toUpperCase()}
                  </p>
                  <h2 className="spatial-title mt-3 text-[clamp(32px,3.6vw,52px)]">{step.title}</h2>
                  <p className="mt-5 max-w-md text-[15.5px] leading-relaxed text-white/65">{step.body}</p>
                </motion.div>
              </AnimatePresence>

              <div className="mt-9 flex max-w-md gap-1.5" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.tag} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span
                      className="block h-full rounded-full bg-gradient-to-r from-teal-300 to-emerald-400 transition-all duration-500"
                      style={{ width: i < idx ? "100%" : i === idx ? "100%" : "0%", opacity: i === idx ? 1 : 0.55 }}
                    />
                  </span>
                ))}
              </div>
            </div>

            {/* phone */}
            <div className="relative flex items-center justify-center" style={{ perspective: "1600px" }}>
              <motion.svg
                aria-hidden
                viewBox="0 0 400 400"
                className="pointer-events-none absolute h-[min(98vh,820px)] w-[min(98vh,820px)] opacity-70"
                style={{ rotate: ringRot }}
              >
                <circle cx="200" cy="200" r="190" fill="none" stroke="rgba(94,234,212,0.28)" strokeWidth="1" strokeDasharray="2 10" />
                <circle cx="200" cy="200" r="150" fill="none" stroke="rgba(94,234,212,0.16)" strokeWidth="1" />
                <circle cx="200" cy="10" r="4" fill="#5eead4" />
              </motion.svg>
              <motion.svg
                aria-hidden
                viewBox="0 0 400 400"
                className="pointer-events-none absolute h-[min(84vh,700px)] w-[min(84vh,700px)] opacity-60"
                style={{ rotate: ringRotRev }}
              >
                <circle cx="200" cy="200" r="190" fill="none" stroke="rgba(125,170,255,0.25)" strokeWidth="1" strokeDasharray="30 14" />
                <circle cx="390" cy="200" r="3.5" fill="#93c5fd" />
              </motion.svg>

              <motion.div
                className="relative h-[min(74vh,640px)] aspect-[600/1210]"
                style={{ rotateY: reduce ? 0 : ry, rotateX: 6, transformStyle: "preserve-3d" }}
              >
                <div className="phone-bezel absolute inset-0 rounded-[2.6rem] p-[7px]" style={{ ["--glow" as string]: step.glow }}>
                  <div className="relative h-full w-full overflow-hidden rounded-[2.1rem] bg-black">
                    {STEPS.map((s, i) => (
                      <Image
                        key={s.src}
                        src={s.src}
                        alt={s.alt}
                        width={600}
                        height={1210}
                        sizes="320px"
                        priority={i === 0}
                        className="absolute inset-0 h-full w-full object-cover transition-all duration-700 ease-out"
                        style={{
                          opacity: i === idx ? 1 : 0,
                          transform: i === idx ? "scale(1)" : i < idx ? "scale(1.06) translateY(-2%)" : "scale(0.96) translateY(2%)",
                          filter: i === idx ? "none" : "blur(6px)",
                        }}
                      />
                    ))}
                    <span aria-hidden className="absolute left-1/2 top-[1.6%] h-[2.3%] w-[26%] -translate-x-1/2 rounded-full bg-black" />
                    <span aria-hidden className="phone-sheen pointer-events-none absolute inset-0" />
                  </div>
                </div>

                {/* depth: floating glass cards in front of the phone */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`a-${idx}`}
                    initial={reduce ? false : { opacity: 0, x: -30, scale: 0.9 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, delay: 0.1 }}
                    className="glass-dark absolute -left-24 top-[22%] w-[170px] rounded-2xl p-3.5"
                    style={{ transform: "translateZ(70px)" }}
                  >
                    <p className="text-[10.5px] font-semibold uppercase tracking-widest text-teal-300">{step.chips[0].k}</p>
                    <p className="mt-1 text-[13px] font-medium leading-snug text-white">{step.chips[0].v}</p>
                  </motion.div>
                </AnimatePresence>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`b-${idx}`}
                    initial={reduce ? false : { opacity: 0, x: 30, scale: 0.9 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, delay: 0.2 }}
                    className="glass-dark absolute -right-24 bottom-[20%] w-[170px] rounded-2xl p-3.5"
                    style={{ transform: "translateZ(110px)" }}
                  >
                    <p className="text-[10.5px] font-semibold uppercase tracking-widest text-sky-300">{step.chips[1].k}</p>
                    <p className="mt-1 text-[13px] font-medium leading-snug text-white">{step.chips[1].v}</p>
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </div>

            {/* step list */}
            <ol className="justify-self-end">
              {STEPS.map((s, i) => (
                <li key={s.tag} className="relative py-3 pl-7">
                  <span
                    className={`absolute left-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border transition-all duration-300 ${
                      i === idx ? "scale-125 border-teal-300 bg-teal-300 shadow-[0_0_14px_rgba(94,234,212,0.9)]" : "border-white/30"
                    }`}
                  />
                  <span className={`text-[14px] font-medium transition-colors duration-300 ${i === idx ? "text-white" : "text-white/35"}`}>
                    {s.tag}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Mobile / tablet: simple stacked story */}
      <div className="spatial-bg relative overflow-hidden px-5 py-16 lg:hidden">
        <span className="spatial-eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> Inside the app
        </span>
        <h2 className="spatial-title mt-4 text-[34px]">Built for the road, not the desk.</h2>
        <div className="mt-10 space-y-14">
          {STEPS.map((s, i) => (
            <motion.div
              key={s.tag}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center gap-6 sm:flex-row sm:gap-10"
            >
              <div className={`w-[210px] shrink-0 ${i % 2 ? "sm:order-2" : ""}`} style={{ transform: `rotate(${i % 2 ? 3 : -3}deg)` }}>
                <PhoneFrame src={s.src} alt={s.alt} glow={s.glow} />
              </div>
              <div className="text-center sm:text-left">
                <p className="font-mono text-[11px] tracking-widest text-teal-300/80">{String(i + 1).padStart(2, "0")} · {s.tag.toUpperCase()}</p>
                <h3 className="mt-2 text-[22px] font-bold leading-tight text-white">{s.title}</h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-white/60">{s.body}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
