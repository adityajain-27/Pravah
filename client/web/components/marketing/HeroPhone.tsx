"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { IconRoute, IconTriangleAlert } from "./icons";

/**
 * The hero's one moving story: a landslide is reported on the phone's route,
 * then the app answers with a safer reroute. Two chips appear in sequence,
 * once, then stay put. The phone tilts toward the pointer on desktop.
 */
export function HeroPhone() {
  const stage = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [seq, setStep] = useState(0);
  const step = reduce ? 2 : seq;

  useEffect(() => {
    if (reduce) return;
    const a = window.setTimeout(() => setStep(1), 1300);
    const b = window.setTimeout(() => setStep(2), 3300);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [reduce]);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = stage.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--ry", `${x * 10}deg`);
    el.style.setProperty("--rx", `${-y * 8}deg`);
  }

  function onLeave() {
    const el = stage.current;
    if (!el) return;
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--rx", "0deg");
  }

  return (
    <div
      className="relative mx-auto hidden w-full max-w-[420px] lg:block"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={{ perspective: "1200px" }}
    >
      {/* glow + radar rings */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2">
        <div className="absolute inset-0 rounded-full bg-teal-400/20 blur-3xl" />
        <div className="ring-out absolute inset-6 rounded-full border border-teal-300/40" />
        <div className="ring-out absolute inset-6 rounded-full border border-teal-300/30 [animation-delay:1.6s]" />
      </div>

      <div
        ref={stage}
        className="relative mx-auto w-[270px] transition-transform duration-200 ease-out"
        style={{
          transform: "rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))",
          transformStyle: "preserve-3d",
        }}
      >
        <div className="phone-float">
          <div className="overflow-hidden rounded-[2.4rem] shadow-[0_40px_90px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
            <Image
              src="/images/app/map-landslide.webp"
              alt="PRAVAH driver app showing a critical landslide alert 12 km ahead on NH-27 with an Accept Reroute button"
              width={240}
              height={604}
              priority
              className="h-auto w-full"
            />
          </div>
        </div>

        {step >= 1 && (
          <div className="chip-in absolute -left-24 top-[16%] z-10 w-[220px] rounded-2xl border border-amber-300/30 bg-neutral-950/80 p-3 shadow-xl backdrop-blur-md">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
                <IconTriangleAlert className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold leading-tight text-white">Landslide on NH-27</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-white/60">Jatinga, 12 km ahead. Crew dispatched.</p>
              </div>
            </div>
          </div>
        )}

        {step >= 2 && (
          <div className="chip-in absolute -right-20 bottom-[14%] z-10 w-[220px] rounded-2xl border border-teal-300/30 bg-neutral-950/80 p-3 shadow-xl backdrop-blur-md">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-400/15 text-teal-300">
                <IconRoute className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold leading-tight text-white">Reroute ready</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-white/60">Lowest-hazard option via Lumding, 12% risk.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
