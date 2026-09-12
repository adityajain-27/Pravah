"use client";

import { useState, type ComponentType } from "react";
import { feedItems, filterPills } from "@/data/disruptions";
import { DisruptionFeed } from "./DisruptionFeed";
import { MapCanvas } from "./MapCanvas";
import {
  IconCar,
  IconCheck,
  IconCompass,
  IconDroplets,
  IconMapPin,
  IconMountain,
  IconRoute,
  IconTriangleAlert,
  IconTruck,
} from "./icons";

const PILL_ICON: Record<string, ComponentType<{ className?: string }>> = {
  all: IconCheck,
  disruptions: IconTriangleAlert,
  risk: IconCompass,
  routes: IconRoute,
  fleet: IconTruck,
  water: IconDroplets,
  terrain: IconMountain,
  districts: IconMapPin,
};

const PILL_TINT: Record<string, string> = {
  disruptions: "text-red-500",
  risk: "text-amber-500",
  routes: "text-teal-500",
  fleet: "text-neutral-500",
  water: "text-sky-500",
  terrain: "text-emerald-600",
  districts: "text-neutral-500",
};

export function LiveMapSection() {
  const [active, setActive] = useState<string>("all");

  return (
    <section className="bg-neutral-50 pb-20 pt-32 lg:pt-36">
      <div className="mx-auto max-w-[1440px] px-6 lg:px-12">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="max-w-lg">
            <div className="flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-neutral-400">
              Live intelligence
              <span className="h-px w-6 bg-teal-500" />
            </div>
            <h1 className="mt-3 text-[34px] font-bold leading-tight text-neutral-900 sm:text-[40px]">
              See what is changing across the{" "}
              <span className="text-teal-600">North East.</span>
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-neutral-500">
              One live view of disruptions, risk zones, routes and field
              intelligence.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 lg:max-w-xl lg:justify-end">
            {filterPills.map((p) => {
              const Icon = PILL_ICON[p.id] ?? IconMapPin;
              const isActive = active === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActive(p.id)}
                  className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
                    isActive
                      ? "border-teal-600 bg-teal-600 text-white"
                      : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isActive ? "text-white" : PILL_TINT[p.id] ?? "text-neutral-400"
                    }`}
                  />
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
          <MapCanvas variant="full" />
          <div className="xl:h-[620px]">
            <DisruptionFeed items={feedItems} variant="full" />
          </div>
        </div>
      </div>
    </section>
  );
}
