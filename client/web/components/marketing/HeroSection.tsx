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
        {/* background: live drone footage, slow cinematic zoom */}
        <div className="absolute inset-0 overflow-hidden">
          {/* desktop / tablet clip — aerial valley + highway flythrough */}
          <video
            className="hero-video-zoom absolute inset-0 hidden h-full w-full object-cover object-[60%_center] sm:block"
            src="/videos/hero-valley-bg.mp4"
            poster="/images/hero-valley-poster.jpg"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
          />
          {/* mobile clip — portrait mountain-pass road */}
          <video
            className="hero-video-zoom absolute inset-0 h-full w-full object-cover object-center sm:hidden"
            src="/videos/hero-mobile-bg.mp4"
            poster="/images/hero-mobile-poster.jpg"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
          />

          {/* faint drifting cloud haze over the footage for extra depth */}
          <div className="pointer-events-none absolute inset-0 mix-blend-screen opacity-40">
            <div className="cloud-drift absolute -top-10 left-[-10%] h-72 w-[70%] rounded-full bg-white/25 blur-3xl" />
            <div className="cloud-drift-slow absolute bottom-0 right-[-10%] h-64 w-[60%] rounded-full bg-white/15 blur-3xl" />
          </div>

          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/45 to-black/85" />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-transparent to-black/40" />
          <div className="absolute inset-0 bg-gradient-to-r from-neutral-950/70 via-transparent to-neutral-950/50" />
        </div>

        {/* copy */}
        <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center px-6 text-center">
          <div className="mb-6 flex items-center gap-3 text-[12px] font-medium tracking-[0.25em] text-white/70">
            <span className="h-px w-6 bg-white/40" />
            DISASTER-RESILIENT LOGISTICS
            <span className="h-px w-6 bg-white/40" />
          </div>

          <h1 className="font-devanagari bg-gradient-to-b from-white to-teal-300 bg-clip-text text-[64px] leading-none text-transparent sm:text-[84px]">
            प्रवाह
          </h1>

          <p className="mt-6 text-[28px] font-semibold leading-tight text-white sm:text-[34px]">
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
      <div className="marquee-track flex w-max gap-5 px-4 sm:px-6 lg:px-12">
        {loop.map((f, i) => {
          const Icon = FEATURE_ICON[f.icon as keyof typeof FEATURE_ICON];
          const hasVideo = "video" in f && Boolean(f.video);
          return (
            <div
              key={`${f.id}-${i}`}
              className="feature-card group relative h-[180px] w-[232px] shrink-0 overflow-hidden rounded-[22px] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.55)] ring-1 ring-white/15 transition-transform duration-500 hover:-translate-y-1.5 sm:h-[196px] sm:w-[260px]"
            >
              {hasVideo ? (
                <video
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  src={f.video}
                  poster={f.image}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="none"
                />
              ) : (
                <Image
                  src={f.image}
                  alt=""
                  fill
                  sizes="260px"
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-black/5" />
              {/* glass rim-light along the top edge */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
              <div className="relative flex h-full flex-col justify-between p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
                  <Icon className="h-4 w-4 text-teal-300" />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold uppercase leading-tight tracking-wide text-white">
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