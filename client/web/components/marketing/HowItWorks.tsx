"use client";

import Image from "next/image";
import { useRef } from "react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { IconCloudRain, IconFieldPerson, IconRoute, IconWifiOff } from "./icons";

type Step = {
  title: string;
  body: string;
  detail: string;
  icon: typeof IconRoute;
  image: string;
  phone: boolean;
  alt: string;
};

const STEPS: Step[] = [
  {
    title: "Sense the risk",
    body: "Rainfall, flood warnings, slope and terrain are checked against every road segment, around the clock.",
    detail: "Government alerts and weather feeds in, one risk picture out.",
    icon: IconCloudRain,
    image: "/images/feature-bridge-fog.jpg",
    phone: false,
    alt: "A mountain bridge in heavy fog",
  },
  {
    title: "Confirm it on the ground",
    body: "Field officers report a blockage in one tap, with a photo and location. Each report adds to a confidence score, so a single rumour never closes a highway.",
    detail: "Works with a weak signal. Reports wait on the phone and send themselves.",
    icon: IconFieldPerson,
    image: "/images/app-screen-alert.png",
    phone: true,
    alt: "Driver app alert for a landslide blockage on NH-27",
  },
  {
    title: "Reroute before the stop",
    body: "When confidence is high enough, the segment is marked impassable and trucks headed through it get a new route, with the risk of each option shown side by side.",
    detail: "Lowest hazard is recommended, not just the shortest time.",
    icon: IconRoute,
    image: "/images/app-screen-routes.png",
    phone: true,
    alt: "Two route options compared by time, distance, blockages and risk",
  },
  {
    title: "Keep the driver moving",
    body: "Turn-by-turn guidance, hazard warnings and an incident button stay in the cab. If the network drops, the app keeps working and syncs when it returns.",
    detail: "Built for hill roads where coverage comes and goes.",
    icon: IconWifiOff,
    image: "/images/app-screen-navhud.png",
    phone: true,
    alt: "Navigation screen with next turn, speed, ETA and a landslide hazard ahead",
  },
];

export function HowItWorks() {
  const track = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: track, offset: ["start 65%", "end 60%"] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section id="how-it-works" className="relative overflow-hidden bg-neutral-950 py-24 text-white lg:py-32">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-teal-500/10 blur-[120px]" />

      <div className="relative mx-auto max-w-[1200px] px-6 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-[34px] font-bold leading-[1.1] tracking-tight sm:text-[48px]">
            From a warning to a new route, in four steps.
          </h2>
          <p className="mt-5 text-[16px] leading-relaxed text-white/60">
            Each step hands over to the next, so a road that closes at noon is already off every driver&rsquo;s route by the time the next truck reaches it.
          </p>
        </div>

        <div ref={track} className="relative mt-20 lg:mt-28">
          {/* the route line: drawn as you scroll */}
          <div aria-hidden className="absolute bottom-0 left-[19px] top-0 w-px bg-white/10 lg:left-1/2 lg:-translate-x-1/2">
            <motion.div
              className="h-full w-full origin-top bg-gradient-to-b from-teal-300 via-teal-400 to-teal-600 shadow-[0_0_14px_rgba(45,212,191,0.8)]"
              style={{ scaleY: reduce ? 1 : fill }}
            />
          </div>

          <ol className="flex flex-col gap-20 lg:gap-32">
            {STEPS.map((s, i) => (
              <StepRow key={s.title} step={s} index={i} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function StepRow({ step, index }: { step: Step; index: number }) {
  const ref = useRef<HTMLLIElement>(null);
  const reduce = useReducedMotion();
  const seen = useInView(ref, { margin: "-35% 0px -35% 0px", once: true });
  const lit = seen || !!reduce;
  const flip = index % 2 === 1;
  const Icon = step.icon;

  return (
    <li ref={ref} className="relative grid grid-cols-[40px_1fr] items-center gap-x-6 lg:grid-cols-2 lg:gap-x-24">
      {/* node on the line */}
      <span
        aria-hidden
        className={`absolute left-0 top-0 z-10 flex h-10 w-10 items-center justify-center rounded-full border transition-all duration-700 lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 ${
          lit
            ? "border-teal-300 bg-teal-400 text-neutral-950 shadow-[0_0_28px_rgba(45,212,191,0.7)]"
            : "border-white/15 bg-neutral-900 text-white/40"
        }`}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>

      <div className={`col-start-2 lg:col-start-auto ${flip ? "lg:order-2 lg:pl-4" : "lg:pr-4 lg:text-right"}`}>
        <p className={`text-[13px] font-medium ${lit ? "text-teal-300" : "text-white/35"} transition-colors duration-700`}>
          Step {index + 1} of {STEPS.length}
        </p>
        <h3 className="mt-2 text-[26px] font-semibold leading-tight tracking-tight sm:text-[32px]">{step.title}</h3>
        <p className="mt-3 max-w-md text-[15.5px] leading-relaxed text-white/65 lg:inline-block">{step.body}</p>
        <p className={`mt-4 text-[13.5px] text-white/45 ${flip ? "" : "lg:ml-auto"} max-w-md`}>{step.detail}</p>
      </div>

      <div className={`col-start-2 mt-8 lg:col-start-auto lg:mt-0 ${flip ? "lg:order-1 lg:justify-self-end" : "lg:justify-self-start"}`}>
        {step.phone ? (
          <div
            className={`relative w-[200px] transition-all duration-1000 ease-out sm:w-[230px] ${
              lit ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
            }`}
          >
            <div aria-hidden className="absolute inset-0 -z-10 scale-110 rounded-[3rem] bg-teal-400/15 blur-2xl" />
            <div className="overflow-hidden rounded-[2rem] shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15">
              <Image src={step.image} alt={step.alt} width={265} height={604} className="h-auto w-full" />
            </div>
          </div>
        ) : (
          <div
            className={`relative aspect-[4/3] w-full max-w-[420px] overflow-hidden lg:w-[420px] rounded-3xl ring-1 ring-white/10 transition-all duration-1000 ease-out ${
              lit ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
            }`}
          >
            <Image src={step.image} alt={step.alt} fill sizes="420px" className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-transparent to-transparent" />
          </div>
        )}
      </div>
    </li>
  );
}