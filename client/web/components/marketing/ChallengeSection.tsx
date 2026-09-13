"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { challengeCards, feedItems, statusStyles } from "@/data/disruptions";
import { DisruptionFeed } from "./DisruptionFeed";
import { MapCanvas } from "./MapCanvas";
import { MapShowcase } from "./MapShowcase";
import {
  IconArrowRight,
  IconClock,
  IconCloudRain,
  IconMapPin,
  IconMountain,
  IconRoute,
  IconShieldCheck,
  IconTriangleAlert,
  IconUsers,
} from "./icons";

const STATS = [
  {
    icon: IconMountain,
    value: "70%",
    label: "of NER is hilly and mountainous",
  },
  {
    icon: IconCloudRain,
    value: "Monsoon",
    label: "brings frequent landslides & floods",
  },
  {
    icon: IconRoute,
    value: "Critical",
    label: "highways connect remote regions",
  },
  {
    icon: IconUsers,
    value: "Essential",
    label: "supplies keep communities alive",
  },
];

export function ChallengeSection() {
  const trackRef = useRef<HTMLDivElement>(null);

  const scrollByCard = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("[data-card]");
    const step = card ? card.offsetWidth + 20 : 320;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section id="whats-inside" className="bg-terrain pb-24 pt-16 sm:pt-24">
      <div className="mx-auto max-w-[1440px] px-6 lg:px-12">
        {/* heading + stats */}
        <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-start">
          <div className="max-w-md">
            <Eyebrow>The real challenge</Eyebrow>
            <h2 className="mt-3 text-[32px] font-bold leading-tight text-neutral-900 sm:text-[38px]">
              Disruptions don&rsquo;t wait.
              <br />
              <span className="text-teal-600">Neither should we.</span>
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-neutral-500">
              Landslides, floods and road damage can isolate communities,
              delay medicines, food and fuel, and force vehicles to stop on
              vulnerable mountain corridors.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4 lg:divide-x lg:divide-neutral-200">
            {STATS.map((s, i) => (
              <div key={i} className={i > 0 ? "lg:pl-8" : ""}>
                <s.icon className="h-6 w-6 text-teal-600" />
                <p className="mt-3 text-[19px] font-bold text-neutral-900">
                  {s.value}
                </p>
                <p className="mt-0.5 max-w-[9rem] text-[12.5px] leading-snug text-neutral-500">
                  {s.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* carousel */}
        <div className="relative mt-12">
          <button
            type="button"
            aria-label="Previous"
            onClick={() => scrollByCard(-1)}
            className="absolute -left-4 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-neutral-600 shadow-lg ring-1 ring-black/5 hover:bg-neutral-50 lg:flex"
          >
            <IconArrowRight className="h-4 w-4 rotate-180" />
          </button>
          <button
            type="button"
            aria-label="Next"
            onClick={() => scrollByCard(1)}
            className="absolute -right-4 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-neutral-600 shadow-lg ring-1 ring-black/5 hover:bg-neutral-50 lg:flex"
          >
            <IconArrowRight className="h-4 w-4" />
          </button>

          <div
            ref={trackRef}
            className="flex gap-5 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {challengeCards.map((c) => {
              const s = statusStyles[c.status];
              return (
                <div
                  key={c.id}
                  data-card
                  className="relative h-[320px] w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-[300px]"
                >
                  <Image src={c.image} alt="" fill className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/10" />

                  <span
                    className={`absolute left-4 top-4 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide ${
                      c.status === "confirmed"
                        ? "bg-red-500 text-white"
                        : c.status === "resolved"
                          ? "bg-emerald-500 text-white"
                          : "bg-amber-500 text-white"
                    }`}
                  >
                    <IconTriangleAlert className="h-3 w-3" />
                    {s.label}
                  </span>

                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <p className="text-[18px] font-bold text-white">
                      {c.title}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[12px] text-white/70">
                      <IconMapPin className="h-3.5 w-3.5" />
                      {c.location}
                    </p>
                    <p className="mt-2 text-[12.5px] leading-snug text-white/85">
                      {c.description}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-white/15 pt-3 text-[11.5px]">
                      <span className="flex items-center gap-1 text-white/60">
                        <IconClock className="h-3.5 w-3.5" />
                        {c.time}
                      </span>
                      <span className="flex items-center gap-1 font-medium text-white">
                        <IconShieldCheck className="h-3.5 w-3.5" />
                        {c.statusLabel}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* live intelligence teaser */}
        <div className="mt-24 grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-3">
            <Eyebrow>Live intelligence</Eyebrow>
            <h3 className="mt-3 text-[26px] font-bold leading-tight text-neutral-900">
              See what is changing across the{" "}
              <span className="text-teal-600">North East.</span>
            </h3>
            <p className="mt-3 text-[14px] leading-relaxed text-neutral-500">
              One live view of disruptions, risk zones, routes and field
              intelligence.
            </p>
            <Link
              href="/live-map"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-teal-600 px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-teal-500"
            >
              Explore live command view
              <IconArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="lg:col-span-5">
            <MapShowcase>
              <MapCanvas variant="compact" />
            </MapShowcase>
          </div>

          <div className="lg:col-span-4">
            <DisruptionFeed items={feedItems} variant="compact" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-neutral-400">
      {children}
      <span className="h-px w-6 bg-teal-500" />
    </div>
  );
}