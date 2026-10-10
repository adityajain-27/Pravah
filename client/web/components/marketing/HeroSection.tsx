import Image from "next/image";
import Link from "next/link";
import { featureStrip } from "@/data/disruptions";
import { HeroPhone } from "./HeroPhone";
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

        {/* copy + phone */}
        <div className="relative z-10 mx-auto grid w-full max-w-[1440px] items-center gap-14 px-6 lg:grid-cols-12 lg:px-12">
          <div className="flex flex-col items-center text-center lg:col-span-7 lg:items-start lg:text-left">
            <div className="rise-in rise-1 mb-6 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] py-1.5 pl-3 pr-4 text-[12.5px] font-medium text-white/80 backdrop-blur">
              <span className="relative flex h-2 w-2">
                <span className="signal-ping absolute inline-flex h-full w-full rounded-full bg-teal-400" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-400" />
              </span>
              Watching the roads of the North East
            </div>

            <h1 className="rise-in rise-2 font-devanagari bg-gradient-to-b from-white to-teal-300 bg-clip-text text-[72px] leading-none text-transparent sm:text-[104px] lg:text-[124px]">
              प्रवाह
            </h1>

            <p className="rise-in rise-3 mt-6 max-w-xl text-[28px] font-semibold leading-[1.15] tracking-tight text-white sm:text-[38px]">
              Keep essential supplies moving when the road ahead changes.
            </p>

            <p className="rise-in rise-4 mt-5 max-w-lg text-[15.5px] leading-relaxed text-white/70">
              PRAVAH reads weather, terrain and reports from the field to spot
              a blocked road early, then reroutes critical loads before a
              truck is stranded on a mountain pass.
            </p>

            <div className="rise-in rise-5 mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <Link
                href="/login"
                className="group inline-flex items-center gap-2 rounded-full bg-teal-500 px-7 py-3.5 text-[15px] font-semibold text-neutral-950 shadow-[0_10px_40px_-8px_rgba(45,212,191,0.65)] transition-all hover:-translate-y-0.5 hover:bg-teal-400"
              >
                Enter command center
                <IconArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link
                href="/#mobile"
                className="inline-flex items-center gap-2 rounded-full border border-white/35 px-7 py-3.5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
              >
                Get the mobile app
              </Link>
              <Link
                href="/#how-it-works"
                className="inline-flex items-center gap-2 px-3 py-3.5 text-[14.5px] font-medium text-white/75 transition-colors hover:text-white"
              >
                <IconPlay className="h-3.5 w-3.5" />
                See how it works
              </Link>
            </div>
          </div>

          <div className="rise-in rise-6 lg:col-span-5">
            <HeroPhone />
          </div>
        </div>

        <div className="rise-in rise-6 absolute inset-x-0 bottom-10 z-10 hidden flex-col items-center gap-1.5 text-[12px] text-white/55 sm:flex">
          <span className="flex h-6 w-4 items-start justify-center rounded-full border border-white/40 p-1">
            <span className="scroll-dot h-1.5 w-0.5 rounded-full bg-white/60" />
          </span>
          Scroll to explore
          <IconChevronDown className="nudge-down h-3.5 w-3.5" />
        </div>
      </section>
    </div>
  );
}

export function FeatureStrip() {
  const loop = [...featureStrip, ...featureStrip];

  return (
    <div className="relative z-10 bg-terrain py-10 sm:py-14">
      <div className="mx-auto max-w-[1600px] overflow-hidden">
        <div className="marquee-track flex w-max gap-5 px-4 sm:px-6 lg:px-12">
          {loop.map((f, i) => {
            const Icon = FEATURE_ICON[f.icon as keyof typeof FEATURE_ICON];
            const hasVideo = "video" in f && Boolean(f.video);
            return (
              <div
                key={`${f.id}-${i}`}
                className="feature-card group relative h-[180px] w-[232px] shrink-0 overflow-hidden rounded-[22px] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.35)] ring-1 ring-black/5 transition-transform duration-500 hover:-translate-y-1.5 sm:h-[196px] sm:w-[260px]"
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
    </div>
  );
}