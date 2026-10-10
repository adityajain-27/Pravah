"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

// Always points at the app-release.apk of the newest GitHub release, so the
// button and the QR code keep working when a new version is published.
const APK_URL =
  "https://github.com/adityajain-27/Pravah/releases/latest/download/app-release.apk";

const SCREENS = [
  {
    id: "cockpit",
    tab: "Pre-trip",
    title: "Start the shift knowing the plan",
    body: "Vehicle, cargo, last sync and saved destinations on one screen, with the risk of each route shown before you set off.",
    src: "/images/app-screen-cockpit.png",
    w: 265,
  },
  {
    id: "alert",
    tab: "Alerts",
    title: "Hear about it before you reach it",
    body: "A blockage ahead arrives with its location, what is known, and the delay it will cost. Accept the reroute or wait and watch.",
    src: "/images/app-screen-alert.png",
    w: 240,
  },
  {
    id: "routes",
    tab: "Routes",
    title: "Compare routes by risk, not only time",
    body: "ETA, distance, blockages and forecast side by side. The lowest-hazard route is recommended, and the cautions are spelled out.",
    src: "/images/app-screen-routes.png",
    w: 267,
  },
  {
    id: "navhud",
    tab: "Navigation",
    title: "Guidance that stays out of the way",
    body: "Next turn, speed, ETA and hazards ahead on one glance, with a report-incident button for what you see on the road.",
    src: "/images/app-screen-navhud.png",
    w: 269,
  },
] as const;

const ADVANCE_MS = 5500;

export function AppDownloadSection() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => setActive((a) => (a + 1) % SCREENS.length), ADVANCE_MS);
    return () => window.clearTimeout(t);
  }, [active, paused]);

  return (
    <section id="mobile" className="relative overflow-hidden bg-neutral-950 py-24 lg:py-32">
      <div className="pointer-events-none absolute inset-0">
        <Image src="/images/app-banner-truck.png" alt="" fill className="object-cover object-[30%_center] opacity-[0.12]" />
        <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/85 to-neutral-950" />
        <div className="absolute inset-0 bg-gradient-to-b from-neutral-950 via-transparent to-neutral-950" />
        <div className="absolute left-1/4 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-teal-500/10 blur-[120px]" />
      </div>

      <div className="relative mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-16 px-6 lg:grid-cols-12 lg:gap-10 lg:px-12">
        {/* device showcase */}
        <div
          className="relative order-2 lg:order-1 lg:col-span-5"
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
        >
          <div aria-hidden className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-400/15 blur-3xl" />
          <div className="relative mx-auto h-[540px] w-[260px] sm:h-[600px] sm:w-[290px]">
            {SCREENS.map((s, i) => (
              <div
                key={s.id}
                aria-hidden={i !== active}
                className={`absolute inset-0 transition-all duration-700 ease-out ${
                  i === active ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-4 scale-95 opacity-0"
                }`}
              >
                <div className="overflow-hidden rounded-[2.4rem] shadow-[0_40px_90px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15">
                  <Image
                    src={s.src}
                    alt={`${s.tab} screen of the PRAVAH driver app`}
                    width={s.w}
                    height={604}
                    className="h-auto w-full"
                    priority={i === 0}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* copy, screen picker, downloads */}
        <div className="order-1 lg:order-2 lg:col-span-7 lg:pl-10">
          <h2 className="max-w-xl text-[32px] font-bold leading-[1.1] tracking-tight text-white sm:text-[46px]">
            The whole network, in the driver&rsquo;s hand.
          </h2>
          <p className="mt-5 max-w-lg text-[15.5px] leading-relaxed text-white/60">
            Drivers get live alerts and safer routes. Field officers report what they see in one tap, and follow each report from sent to decided.
          </p>

          <div role="tablist" aria-label="App screens" className="mt-9 flex flex-col gap-2">
            {SCREENS.map((s, i) => {
              const on = i === active;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setActive(i)}
                  className={`group relative overflow-hidden rounded-2xl border px-5 py-4 text-left transition-colors ${
                    on ? "border-teal-400/40 bg-white/[0.06]" : "border-white/10 bg-transparent hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="flex items-center justify-between gap-4">
                    <span className={`text-[16px] font-semibold ${on ? "text-white" : "text-white/70"}`}>{s.title}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${on ? "bg-teal-400 text-neutral-950" : "bg-white/10 text-white/60"}`}>
                      {s.tab}
                    </span>
                  </span>
                  <span
                    className={`grid transition-all duration-500 ${on ? "mt-2 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                  >
                    <span className="overflow-hidden text-[14px] leading-relaxed text-white/60">{s.body}</span>
                  </span>
                  {on && !paused && (
                    <span
                      key={`bar-${active}`}
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-teal-400"
                      style={{ animation: `tab-progress ${ADVANCE_MS}ms linear forwards` }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* download row: button and QR work as one unit */}
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href={APK_URL}
              className="sheen relative inline-flex items-center gap-3 overflow-hidden rounded-full bg-white px-6 py-3.5 text-[15px] font-semibold text-neutral-900 transition-transform hover:scale-[1.03]"
            >
              <AndroidMark className="h-5 w-5" />
              Download APK
              <DownloadIcon className="h-4 w-4" />
            </Link>

            <Link
              href={APK_URL}
              className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 pr-4 backdrop-blur transition-colors hover:border-teal-400/40 hover:bg-white/[0.07]"
            >
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white">
                <Image src="/images/qr.png" alt="Scan to download the PRAVAH app" fill sizes="64px" className="object-contain p-1" />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-white">Scan to install</p>
                <p className="mt-0.5 text-[12px] text-white/50">Android, free download</p>
              </div>
            </Link>
          </div>
          <p className="mt-4 max-w-md text-[12.5px] leading-relaxed text-white/40">
            If Android blocks the install, allow &ldquo;Install unknown apps&rdquo; for your browser, then open the file again.
          </p>
        </div>
      </div>
    </section>
  );
}

function AndroidMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M6.5 8.5v6.2a1 1 0 0 0 1 1h.7v2.8a1.3 1.3 0 0 0 2.6 0v-2.8h1.4v2.8a1.3 1.3 0 0 0 2.6 0v-2.8h.7a1 1 0 0 0 1-1V8.5H6.5Z" />
      <path d="M6.9 7.7h10.2a5.1 5.1 0 0 0-2.3-3.3l.8-1.3a.35.35 0 0 0-.6-.35l-.85 1.35a5.7 5.7 0 0 0-4.3 0L9.05 2.75a.35.35 0 1 0-.6.35l.8 1.3a5.1 5.1 0 0 0-2.35 3.3Z" />
      <circle cx="9.3" cy="6" r="0.5" fill="#050505" />
      <circle cx="14.7" cy="6" r="0.5" fill="#050505" />
      <rect x="4" y="8.5" width="1.6" height="6" rx="0.8" />
      <rect x="18.4" y="8.5" width="1.6" height="6" rx="0.8" />
    </svg>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 3v12" />
      <path d="m7 11 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}