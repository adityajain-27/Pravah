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
      <section className="relative flex min-h-[720px] flex-col justify-center overflow-hidden pt-28 pb-40 sm:min-h-[780px] lg:min-h-[860px]">
        {/* background photography — single clean plate, no double-blend seam */}
        <div className="absolute inset-0">
          <Image
            src="/images/hero-truck.jpg"
            alt=""
            fill
            priority
            quality={95}
            sizes="100vw"
            className="object-cover object-[32%_38%]"
          />
          <div
            className="absolute inset-y-0 right-0 w-[62%]"
            style={{
              maskImage:
                "linear-gradient(to left, black 45%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to left, black 45%, transparent 100%)",
            }}
          >
            <Image
              src="/images/hero-valley.jpg"
              alt=""
              fill
              priority
              quality={95}
              sizes="100vw"
              className="object-cover object-[72%_center]"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/35 to-black/85" />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-transparent to-black/25" />
          <div className="absolute inset-0 bg-neutral-950/10" />
        </div>

        {/* drifting cloud / mist layer — the "entry" motion, most visible on mobile */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] overflow-hidden sm:h-[38%]"
        >
          <svg
            className="cloud-drift absolute -bottom-6 left-[-10%] w-[130%] opacity-80"
            viewBox="0 0 1200 260"
            fill="none"
          >
            <path
              d="M0 180C120 130 220 210 340 160C460 110 560 190 700 150C840 110 940 200 1080 160C1160 136 1200 150 1200 150V260H0V180Z"
              fill="white"
              fillOpacity="0.08"
            />
          </svg>
          <svg
            className="cloud-drift-slow absolute -bottom-10 left-[-15%] w-[135%] opacity-70"
            viewBox="0 0 1200 260"
            fill="none"
          >
            <path
              d="M0 210C140 170 260 230 400 190C540 150 640 220 780 190C920 160 1020 220 1160 190C1180 186 1200 190 1200 190V260H0V210Z"
              fill="white"
              fillOpacity="0.10"
            />
          </svg>
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 to-transparent" />
        </div>

        {/* copy */}
        <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center px-6 text-center">
          <div className="mb-6 flex items-center gap-3 text-[12px] font-medium tracking-[0.25em] text-white/70">
            <span className="h-px w-6 bg-white/40" />
            DISASTER-RESILIENT LOGISTICS
            <span className="h-px w-6 bg-white/40" />
          </div>

          <div className="relative">
            <h1 className="font-devanagari bg-gradient-to-b from-white via-white to-teal-300 bg-clip-text text-[64px] font-bold leading-none text-transparent drop-shadow-[0_2px_24px_rgba(0,0,0,0.35)] sm:text-[88px]">
              प्रवाह
            </h1>
            <svg
              className="absolute -bottom-2 left-1/2 h-4 w-[70%] -translate-x-1/2 sm:h-5"
              viewBox="0 0 220 20"
              fill="none"
              preserveAspectRatio="none"
            >
              <path
                d="M2 12c18-10 36-10 54 0s36 10 54 0 36-10 54 0 36 10 54 0"
                stroke="url(#waveGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <defs>
                <linearGradient id="waveGrad" x1="0" y1="0" x2="220" y2="0">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#14B899" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          <p className="mt-8 text-[26px] font-semibold leading-tight text-white sm:text-[34px]">
            Keep essential supplies moving
            <br />
            when the <span className="text-teal-400">road ahead changes.</span>
          </p>

          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-white/70">
            PRAVAH combines weather, terrain, field intelligence and AI to
            anticipate disruptions and reroute critical logistics across the
            North East.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/live-map"
              className="inline-flex items-center gap-2 rounded-full bg-teal-600 px-6 py-3 text-[14.5px] font-semibold text-white shadow-lg shadow-teal-950/30 transition-all hover:bg-teal-500 hover:shadow-teal-900/40"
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

          <div className="mt-14 flex flex-col items-center gap-1.5 text-[11px] tracking-[0.15em] text-white/55">
            <span className="flex h-6 w-4 items-start justify-center rounded-full border border-white/40 p-1">
              <span className="h-1.5 w-0.5 rounded-full bg-white/60" />
            </span>
            SCROLL TO EXPLORE
            <IconChevronDown className="h-3.5 w-3.5" />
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
