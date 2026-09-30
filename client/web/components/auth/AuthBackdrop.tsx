import type React from "react";
import { IconCloudRain, IconFieldPerson, IconRoute } from "@/components/marketing/icons";

const CHIPS = [
  { icon: IconCloudRain, text: "Weather & terrain, fused live", pos: "left-[6%] top-[16%]", delay: "rise-4" },
  { icon: IconRoute, text: "Reroutes before a road closes", pos: "right-[7%] top-[26%]", delay: "rise-5" },
  { icon: IconFieldPerson, text: "Every field report, verified", pos: "left-[9%] bottom-[14%]", delay: "rise-6" },
] as const;

export function AuthBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#050807]">
      {/* base glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(90% 70% at 8% 0%, rgba(20,184,153,0.20) 0%, transparent 60%)," +
            "radial-gradient(70% 60% at 100% 10%, rgba(45,156,219,0.12) 0%, transparent 60%)," +
            "radial-gradient(80% 50% at 50% 100%, rgba(20,184,153,0.10) 0%, transparent 60%)",
        }}
      />

      {/* giant ghost wordmark — the same devanagari treatment as the
          marketing hero, turned right down as a watermark rather than a
          headline */}
      <div
        aria-hidden
        className="font-devanagari pointer-events-none absolute -right-[6%] -top-[6%] select-none text-[420px] leading-none text-white/[0.035] sm:text-[520px] lg:text-[620px]"
      >
        प्रवाह
      </div>

      {/* mountain skyline — two layered ridgelines, North East terrain in
          silhouette rather than a literal photo */}
      <svg
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[46%] w-full"
        viewBox="0 0 1600 500"
        preserveAspectRatio="none"
      >
        <path
          d="M0 320 L140 220 L260 280 L420 140 L560 240 L720 120 L880 260 L1040 160 L1200 270 L1360 180 L1520 260 L1600 220 L1600 500 L0 500 Z"
          fill="#0d9488"
          opacity="0.07"
        />
        <path
          d="M0 400 L120 320 L300 380 L460 280 L620 370 L800 260 L960 370 L1140 290 L1320 380 L1480 300 L1600 360 L1600 500 L0 500 Z"
          fill="#0f766e"
          opacity="0.10"
        />
      </svg>

      {/* the signature piece: a glowing route line that actually flows —
          "pravah" is the current/stream this whole product is named for */}
      <svg
        aria-hidden
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="flowGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0" />
            <stop offset="18%" stopColor="#2dd4bf" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#5eead4" stopOpacity="0.8" />
            <stop offset="82%" stopColor="#2dd4bf" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M70 110 C300 70, 430 250, 380 420 C340 570, 170 610, 250 760 C330 900, 700 820, 900 680 C1100 540, 1300 560, 1420 700 C1500 790, 1560 820, 1610 780"
          fill="none"
          stroke="url(#flowGrad)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          className="flow-line"
          d="M70 110 C300 70, 430 250, 380 420 C340 570, 170 610, 250 760 C330 900, 700 820, 900 680 C1100 540, 1300 560, 1420 700 C1500 790, 1560 820, 1610 780"
          fill="none"
          stroke="#99f6e4"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeDasharray="3 28"
          opacity="0.9"
        />
        {[
          { cx: 380, cy: 420 },
          { cx: 900, cy: 680 },
          { cx: 1420, cy: 700 },
        ].map((p) => (
          <g key={`${p.cx}-${p.cy}`}>
            <circle cx={p.cx} cy={p.cy} r="10" fill="#2dd4bf" opacity="0.12" />
            <circle className="pulse-dot" cx={p.cx} cy={p.cy} r="3.5" fill="#5eead4" />
          </g>
        ))}
      </svg>

      {/* faint dot-grid texture */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.6) 1px, transparent 0)",
          backgroundSize: "26px 26px",
          WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 60%, transparent 100%)",
          maskImage: "linear-gradient(to bottom, black 0%, black 60%, transparent 100%)",
        }}
      />

      {/* floating capability chips — quiet, descriptive, not claiming to
          be live data. Hidden below lg: at that width they'd overlap the
          card or crowd a screen already tight on room. */}
      {CHIPS.map(({ icon: Icon, text, pos, delay }) => (
        <div
          key={text}
          className={`rise-in ${delay} pointer-events-none absolute hidden ${pos} max-w-[190px] items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2.5 backdrop-blur-md lg:flex`}
        >
          <Icon width={15} height={15} className="shrink-0 text-teal-300/90" />
          <span className="text-[11.5px] font-medium leading-snug text-white/55">{text}</span>
        </div>
      ))}

      {/* radial spotlight behind the card so all of the above recedes
          exactly where it needs to */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(38% 46% at 50% 52%, rgba(2,6,5,0.65) 0%, transparent 70%)",
        }}
      />

      <div className="relative z-10 flex min-h-dvh items-center justify-center px-4 py-10">{children}</div>
    </div>
  );
}
