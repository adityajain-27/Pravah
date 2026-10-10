"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "framer-motion";

function CountUp({ to, decimals = 0 }: { to: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });
  const reduce = useReducedMotion();
  const [counted, setVal] = useState(0);
  const val = reduce ? to : counted;

  useEffect(() => {
    if (!inView || reduce) return;
    const c = animate(0, to, { duration: 1.6, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => setVal(v) });
    return () => c.stop();
  }, [inView, reduce, to]);

  return (
    <span ref={ref} className="tabular-nums">
      {val.toFixed(decimals)}
    </span>
  );
}

const FACTS: { value: React.ReactNode; unit?: string; label: string }[] = [
  { value: <CountUp to={8} />, label: "north-eastern states in one picture, from the Brahmaputra plains to the Eastern Himalaya" },
  { value: <CountUp to={6} />, unit: "lakh", label: "road segments modelled, each one tracked as open, at risk or impassable" },
  { value: <CountUp to={1} />, unit: "km", label: "buffer drawn around a confirmed disruption to find every route it touches" },
  { value: "Offline", label: "reports and GPS pings wait on the phone and send themselves when the signal returns" },
];

export function ImpactSection() {
  return (
    <section id="impact" className="bg-terrain py-24 lg:py-32">
      <div className="mx-auto grid max-w-[1440px] items-center gap-14 px-6 lg:grid-cols-12 lg:gap-16 lg:px-12">
        <div className="relative lg:col-span-5">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] shadow-[0_40px_80px_-30px_rgba(10,40,35,0.55)]">
            <Image src="/images/feature-village.jpg" alt="A hill village along a mountain road in the North East" fill sizes="(min-width:1024px) 40vw, 100vw" className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/80 via-transparent to-transparent" />
            <p className="absolute inset-x-6 bottom-6 text-[19px] font-semibold leading-snug text-white sm:text-[22px]">
              One washed-out bridge can cut off a whole valley.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7">
          <h2 className="max-w-xl text-[32px] font-bold leading-[1.1] tracking-tight text-neutral-900 sm:text-[44px]">
            Built around how the North East actually moves.
          </h2>
          <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-neutral-600">
            Hill roads, monsoon landslides and patchy coverage are the starting point, not edge cases. That shapes how PRAVAH senses, decides and reaches the driver.
          </p>

          <dl className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2">
            {FACTS.map((f, i) => (
              <div key={i} className="border-t border-neutral-900/10 pt-5">
                <dt className="flex items-baseline gap-2 text-[44px] font-bold leading-none tracking-tight text-neutral-900 sm:text-[54px]">
                  <span className="bg-gradient-to-b from-neutral-900 to-teal-700 bg-clip-text text-transparent">{f.value}</span>
                  {f.unit && <span className="text-[20px] font-semibold text-teal-700">{f.unit}</span>}
                </dt>
                <dd className="mt-3 max-w-xs text-[14.5px] leading-relaxed text-neutral-600">{f.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}