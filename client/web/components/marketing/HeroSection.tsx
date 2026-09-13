import Image from "next/image";
import Link from "next/link";
import { featureStrip } from "@/data/disruptions";
import {
  IconArrowRight,
  IconChevronDown,
  IconCloudRain,
  IconFieldPerson,
  IconPackage,
  IconPlay,
  IconRoute,
  IconTriangleAlert,
  IconTruck,
  IconWifiOff,
} from "./icons";

const FEATURE_ICON = {
  alert: IconTriangleAlert,
  cloud: IconCloudRain,
  route: IconRoute,
  person: IconFieldPerson,
  package: IconPackage,
  "wifi-off": IconWifiOff,
  truck: IconTruck,
} as const;

const OVERLAP = 96; // px the feature strip pulls up into the hero — tune to taste

export function HeroSection() {
  return (
    <div className="relative bg-neutral-950">
      {/* ---- hero backdrop + copy ---- */}
      <section className="relative flex min-h-[760px] flex-col justify-center overflow-hidden pt-28 pb-40 lg:min-h-[860px]">
        {/* background photography */}
        <div className="absolute inset-0">
          <Image
            src="/images/hero-valley.jpg"
            alt=""
            fill
            priority
            className="object-cover object-[68%_center]"
          />
          <div
            className="absolute inset-y-0 left-0 w-[56%]"
            style={{
              maskImage: "linear-gradient(to right, black 55%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to right, black 55%, transparent 100%)",
            }}
          >
            <Image
              src="/images/hero-truck.jpg"
              alt=""
              fill
              priority
              className="object-cover object-[30%_center]"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/45 to-black/80" />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-transparent to-black/30" />
        </div>

        {/* Drifting mist layer — the hero's ambient motion, and the reason the
            valley reads as weather rather than a still photo. Two bands at
            different speeds (the slow one runs in reverse) so the parallax
            doesn't look like one sheet sliding. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] overflow-hidden sm:h-[38%]"
        >
          <svg
            className="cloud-drift absolute -bottom-6 left-[-10%] w-[130%]"
            viewBox="0 0 1200 260"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M0 180C120 130 220 210 340 160C460 110 560 190 700 150C840 110 940 200 1080 160C1160 136 1200 150 1200 150V260H0V180Z"
              fill="white"
              fillOpacity="0.08"
            />
          </svg>
          <svg
            className="cloud-drift-slow absolute -bottom-10 left-[-15%] w-[135%]"
            viewBox="0 0 1200 260"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M0 210C140 170 260 230 400 190C540 150 640 220 780 190C920 160 1020 220 1160 190C1180 186 1200 190 1200 190V260H0V210Z"
              fill="white"
              fillOpacity="0.10"
            />
          </svg>
        </div>

        {/* copy — each block fades up on load, staggered top to bottom */}
        <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center px-6 text-center">
          <div className="rise-in rise-1 mb-6 flex items-center gap-3 text-[12px] font-medium tracking-[0.25em] text-white/70">
            <span className="h-px w-6 bg-white/40" />
            DISASTER-RESILIENT LOGISTICS
            <span className="h-px w-6 bg-white/40" />
          </div>

          <h1 className="font-devanagari rise-in rise-2 bg-gradient-to-b from-white to-teal-300 bg-clip-text text-[64px] leading-none text-transparent sm:text-[84px]">
            प्रवाह
          </h1>

          <p className="rise-in rise-3 mt-6 text-[28px] font-semibold leading-tight text-white sm:text-[34px]">
            Keep essential supplies moving
            <br />
            when the <span className="text-teal-400">road ahead changes.</span>
          </p>

          <p className="rise-in rise-4 mt-5 max-w-xl text-[15px] leading-relaxed text-white/70">
            PRAVAH combines weather, terrain, field intelligence and AI to
            anticipate disruptions and reroute critical logistics across the
            North East.
          </p>

          <div className="rise-in rise-5 mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-full bg-teal-600 px-6 py-3 text-[14.5px] font-semibold text-white transition-colors hover:bg-teal-500"
            >
              Enter Command Center
              <IconArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/#how-it-works"
              className="inline-flex items-center gap-2 rounded-full border border-white/35 px-6 py-3 text-[14.5px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              <IconPlay className="h-3.5 w-3.5" />
              See how it works
            </Link>
          </div>

          <div className="rise-in rise-6 mt-14 flex flex-col items-center gap-1.5 text-[11px] tracking-[0.15em] text-white/55">
            <span className="flex h-6 w-4 items-start justify-center rounded-full border border-white/40 p-1">
              {/* the dot rides down the "mouse" — makes the cue read as scrollable */}
              <span className="scroll-dot h-1.5 w-0.5 rounded-full bg-white/60" />
            </span>
            SCROLL TO EXPLORE
            <IconChevronDown className="nudge-down h-3.5 w-3.5" />
          </div>
        </div>
      </section>
    </div>
  );
}

export function FeatureStrip() {
  const loop = [...featureStrip, ...featureStrip];

  return (
    <div
      className="relative z-10 mx-auto max-w-[1600px] overflow-hidden"
      style={{ transform: `translateY(-${OVERLAP}px)`, marginBottom: -OVERLAP }}
    >
      <div className="marquee-track flex w-max gap-4 px-4 sm:px-6 lg:px-12">
        {loop.map((f, i) => {
          const Icon = FEATURE_ICON[f.icon as keyof typeof FEATURE_ICON];
          return (
            <div
              key={`${f.id}-${i}`}
              className="group relative h-[168px] w-[220px] shrink-0 overflow-hidden rounded-2xl shadow-lg shadow-black/20 ring-1 ring-black/5 sm:h-[184px] sm:w-[248px]"
            >
              <Image
                src={f.image}
                alt=""
                fill
                sizes="248px"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />
              <div className="relative flex h-full flex-col justify-between p-3.5">
                <Icon className="h-5 w-5 text-teal-300" />
                <div>
                  <p className="text-[13px] font-semibold uppercase leading-tight tracking-wide text-white">
                    {f.title}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-white/70">
                    {f.description}
                  </p>
                  <IconArrowRight className="mt-2 h-4 w-4 text-teal-300 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
