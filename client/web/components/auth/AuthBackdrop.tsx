import type React from "react";
import Image from "next/image";

// Traced directly off feature-hairpin.jpg (905x672 natural size) by eye
// against a coordinate grid — this is the actual switchback in the photo,
// not an abstract curve, which is why it has to stay in the image's own
// coordinate space (see the matching viewBox below).
const ROAD_PATH =
  "M730 140 C680 160 640 190 615 225 C595 250 555 265 555 300 " +
  "C555 330 595 340 600 385 C610 440 560 480 470 505 " +
  "C390 525 320 520 290 470 C265 430 300 390 365 385 " +
  "C430 380 480 410 520 450 C560 490 590 470 610 500 " +
  "C630 530 650 560 662 605";

const CHIPS = [
  { text: "Weather & terrain, fused live", pos: "right-[6%] top-[12%]", delay: "rise-4" },
  { text: "Every field report, verified", pos: "right-[7%] bottom-[16%]", delay: "rise-5" },
] as const;

export function AuthBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#050504]">
      {/* the photo + the glowing trace, locked to the same coordinate
          space so the line sits on the real road at every screen size */}
      <div className="absolute inset-0">
        <Image
          src="/images/feature-hairpin.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <svg
          aria-hidden
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 905 672"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id="roadGlow" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5eead4" stopOpacity="0.9" />
              <stop offset="60%" stopColor="#2dd4bf" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.5" />
            </linearGradient>
          </defs>
          <path d={ROAD_PATH} fill="none" stroke="#042f2a" strokeOpacity="0.5" strokeWidth="9" strokeLinecap="round" />
          <path d={ROAD_PATH} fill="none" stroke="url(#roadGlow)" strokeWidth="3.5" strokeLinecap="round" />
          <path
            className="flow-line"
            d={ROAD_PATH}
            fill="none"
            stroke="#f0fdfa"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="2 22"
          />
          <g>
            <circle cx="730" cy="140" r="9" fill="#2dd4bf" opacity="0.18" />
            <circle className="pulse-dot" cx="730" cy="140" r="3.2" fill="#f0fdfa" />
          </g>
          <g>
            <circle cx="662" cy="605" r="9" fill="#2dd4bf" opacity="0.18" />
            <circle className="pulse-dot" cx="662" cy="605" r="3.2" fill="#f0fdfa" />
          </g>
        </svg>

        {/* colour the photo toward the brand instead of leaving it a
            neutral travel-blog green */}
        <div className="absolute inset-0 bg-teal-950/35 mix-blend-multiply" />

        {/* scrims: dark from the left on desktop (where the form sits),
            dark from the bottom on mobile (same reasoning, rotated) */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050504] via-[#050504]/55 to-transparent lg:bg-gradient-to-r lg:from-[#050504] lg:via-[#050504]/75 lg:via-45% lg:to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#050504]/70 via-transparent to-[#050504]/50" />
      </div>

      {/* quiet capability notes, set directly on the visible part of the
          photo — desktop only, there's no room for them without crowding
          the form on a phone */}
      {CHIPS.map(({ text, pos, delay }) => (
        <div
          key={text}
          className={`rise-in ${delay} pointer-events-none absolute hidden ${pos} max-w-[180px] rounded-lg border border-white/15 bg-black/20 px-3.5 py-2.5 backdrop-blur-sm lg:block`}
        >
          <span className="text-[11.5px] font-medium leading-snug text-white/80">{text}</span>
        </div>
      ))}

      {/* content sits directly in the dark side of the frame — bottom on
          mobile, left on desktop — no card, no border, just the elements */}
      <div className="relative z-10 flex min-h-dvh flex-col justify-end lg:flex-row lg:items-center lg:justify-start">
        <div className="rise-in w-full px-6 pb-10 pt-28 sm:px-10 lg:w-[48%] lg:max-w-[540px] lg:px-16 lg:py-0">
          {children}
        </div>
      </div>
    </div>
  );
}