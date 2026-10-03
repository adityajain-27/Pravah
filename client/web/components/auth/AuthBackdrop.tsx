"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

// Traced off feature-hairpin.jpg (905x672 natural size) against a
// coordinate grid — the actual switchback in the photo, which is why this
// has to stay in the image's own coordinate space (matching viewBox below).
const MAIN_ROAD =
  "M730 140 C680 160 640 190 615 225 C595 250 555 265 555 300 " +
  "C555 330 595 340 600 385 C610 440 560 480 470 505 " +
  "C390 525 320 520 290 470 C265 430 300 390 365 385 " +
  "C430 380 480 410 520 450 C560 490 590 470 610 500 " +
  "C630 530 650 560 662 605";

// Branches off the main road partway up and runs off to open ground — the
// one dashed, moving line on the page, standing for a proposed alternate
// the console is suggesting rather than a confirmed, monitored route.
const ALT_ROUTE = "M600 385 C660 370 720 350 760 335 C775 330 780 328 785 325";

const READOUTS = [
  { x: 730, y: 140, label: "SECTOR NE-04", sub: "STABLE", anchor: "left" as const },
  { x: 662, y: 605, label: "NH-13", sub: "MONITORED", anchor: "up" as const },
];

const ALT_TAG = { x: 785, y: 325, label: "ALT. ROUTE", sub: "PROPOSED" };

function pct(v: number, total: number) {
  return `${((v / total) * 100).toFixed(1)}%`;
}

function LiveClock() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () =>
      setTime(new Date().toLocaleTimeString("en-IN", { hour12: false, timeZone: "Asia/Kolkata" }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  // render nothing until mounted — avoids a server/client time mismatch
  if (!time) return <span className="font-mono text-[11px] text-white/0">00:00:00</span>;
  return (
    <span className="flex items-center gap-1.5 font-mono text-[11px] tracking-wide text-white/70">
      <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-teal-400" />
      {time} IST
    </span>
  );
}

function ReadoutTag({ x, y, label, sub, anchor }: (typeof READOUTS)[number]) {
  const style = { left: pct(x, 905), top: pct(y, 672) };
  const boxAlign =
    anchor === "left" ? "right-full mr-2.5 top-1/2 -translate-y-1/2" : "bottom-full mb-2.5 left-1/2 -translate-x-1/2";
  return (
    <div className="pointer-events-none absolute z-10 hidden lg:block" style={style}>
      <span className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-teal-300/70 bg-teal-300/30" />
      <div className={`absolute whitespace-nowrap rounded border border-white/15 bg-black/35 px-2 py-1 backdrop-blur-sm ${boxAlign}`}>
        <p className="font-mono text-[9.5px] tracking-[0.1em] text-white/80">{label}</p>
        <p className="font-mono text-[9px] tracking-[0.1em] text-teal-300/90">{sub}</p>
      </div>
    </div>
  );
}

export function AuthBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#050504]">
      <div className="absolute inset-0">
        <Image src="/images/feature-hairpin.jpg" alt="" fill priority sizes="100vw" className="object-cover" />

        <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 905 672" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="roadGlow" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5eead4" stopOpacity="0.9" />
              <stop offset="60%" stopColor="#2dd4bf" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.5" />
            </linearGradient>
          </defs>

          {/* the monitored road — steady, no motion; this is the "known,
              tracked" state */}
          <path d={MAIN_ROAD} fill="none" stroke="#042f2a" strokeOpacity="0.5" strokeWidth="9" strokeLinecap="round" />
          <path d={MAIN_ROAD} fill="none" stroke="url(#roadGlow)" strokeWidth="3" strokeLinecap="round" />

          {/* the proposed alternate — the only moving line on the page,
              and it means something specific: "suggested, not yet taken" */}
          <path d={ALT_ROUTE} fill="none" stroke="#2dd4bf" strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" className="hidden lg:block" />
          <path
            className="flow-line hidden lg:block"
            d={ALT_ROUTE}
            fill="none"
            stroke="#99f6e4"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="7 10"
          />
        </svg>

        <div className="absolute inset-0 bg-teal-950/35 mix-blend-multiply" />

        {/* radar-style sweep */}
        <div
          className="hud-scan pointer-events-none absolute inset-y-0 w-[16%] opacity-[0.10] mix-blend-screen"
          style={{ background: "linear-gradient(100deg, transparent 0%, #5eead4 50%, transparent 100%)" }}
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#050504] via-[#050504]/55 to-transparent lg:bg-gradient-to-r lg:from-[#050504] lg:via-[#050504]/75 lg:via-45% lg:to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#050504]/70 via-transparent to-[#050504]/50" />
      </div>

      {READOUTS.map((r) => (
        <ReadoutTag key={r.label} {...r} />
      ))}
      <div className="pointer-events-none absolute z-10 hidden lg:block" style={{ left: pct(ALT_TAG.x, 905), top: pct(ALT_TAG.y, 672) }}>
        <span className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-teal-300/70 bg-teal-300/30" />
        <div className="absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded border border-white/15 bg-black/35 px-2 py-1 backdrop-blur-sm">
          <p className="font-mono text-[9.5px] tracking-[0.1em] text-white/80">{ALT_TAG.label}</p>
          <p className="font-mono text-[9px] tracking-[0.1em] text-teal-300/90">{ALT_TAG.sub}</p>
        </div>
      </div>

      {/* HUD corner brackets — frame the open/visible side of the shot.
          Kept clear of the "Back to overview" link, which owns the
          top-left corner on every breakpoint. */}
      <div className="pointer-events-none absolute right-6 top-6 hidden h-10 w-10 border-r-2 border-t-2 border-teal-300/40 lg:block" />
      <div className="pointer-events-none absolute bottom-6 right-6 hidden h-10 w-10 border-b-2 border-r-2 border-teal-300/40 lg:block" />
      <div className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 border-b-2 border-l-2 border-teal-300/30 lg:hidden" />
      <div className="pointer-events-none absolute right-4 top-4 h-7 w-7 border-r-2 border-t-2 border-teal-300/30 lg:hidden" />

      <div className="absolute right-9 top-9 z-10 hidden lg:block">
        <LiveClock />
      </div>
      <div className="absolute right-7 top-6 z-10 lg:hidden">
        <LiveClock />
      </div>

      <div className="relative z-10 flex min-h-dvh flex-col justify-end lg:flex-row lg:items-center lg:justify-start">
        <div className="rise-in w-full px-6 pb-10 pt-28 sm:px-10 lg:w-[48%] lg:max-w-[540px] lg:px-16 lg:py-0">
          {children}
        </div>
      </div>
    </div>
  );
}
