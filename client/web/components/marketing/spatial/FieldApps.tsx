"use client";

import Image from "next/image";
import { useRef } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";

const APK_URL = "https://github.com/adityajain-27/Pravah/releases/latest/download/app-release.apk";

function Phone({ src, alt, glow }: { src: string; alt: string; glow: string }) {
  return (
    <div className="sp-phone relative aspect-[600/1210] w-full rounded-[2.4rem] p-[6px]" style={{ ["--glow" as string]: glow }}>
      <span aria-hidden className="absolute -left-[2px] top-[18%] h-8 w-[3px] rounded-l bg-white/25" />
      <span aria-hidden className="absolute -right-[2px] top-[24%] h-16 w-[3px] rounded-r bg-white/25" />
      <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-black">
        <Image src={src} alt={alt} width={600} height={1210} sizes="260px" className="h-full w-full object-cover" />
        <span aria-hidden className="absolute left-1/2 top-[1.6%] h-[2.3%] w-[26%] -translate-x-1/2 rounded-full bg-black" />
        <span aria-hidden className="sp-sheen pointer-events-none absolute inset-0" />
      </div>
    </div>
  );
}

export function FieldApps() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const px = useSpring(0, { stiffness: 80, damping: 18 });
  const sh = useTransform(px, (v) => `${v * 14}px`);
  const sh2 = useTransform(px, (v) => `${v * -10}px`);

  return (
    <section id="apps" className="sp-aurora sp-noise relative overflow-hidden py-24 lg:py-32">
      <div className="relative z-10 mx-auto grid max-w-[1280px] items-center gap-16 px-5 sm:px-8 lg:grid-cols-[1fr_1fr]">
        <div>
          <span className="sp-eyebrow"><span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> Field apps</span>
          <h2 className="sp-title mt-5 text-[clamp(32px,4.2vw,56px)]">The ground truth, in every pocket.</h2>
          <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-white/60">The command center sees the network. Drivers and field officers are its eyes and hands, on an Android app built to keep working when the signal doesn&apos;t.</p>

          <div className="mt-8 grid gap-3.5 sm:grid-cols-2">
            {[
              ["Drivers", "Hazard-aware navigation, a swipe to confirm arrival, one-tap delay reports. GPS pings queue offline."],
              ["Field officers", "Report a disruption in about twenty seconds with a photo and GPS, then follow it through review."],
            ].map(([t, b]) => (
              <div key={t} className="sp-card p-5">
                <p className="sp-disp text-[18px] font-semibold text-white">{t}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-white/55">{b}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-5">
            <div className="sp-glass rounded-2xl p-2.5">
              <Image src="/images/qr.png" alt="QR code to download the PRAVAH Android app" width={104} height={104} className="rounded-xl bg-white" />
            </div>
            <div>
              <a href={APK_URL} className="sp-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
                Download Android APK
              </a>
              <p className="mt-3 text-[12.5px] text-white/45">Scan to install, or tap the button on your phone.</p>
            </div>
          </div>
        </div>

        <div
          ref={ref}
          className="relative mx-auto h-[520px] w-full max-w-[560px] sm:h-[600px]"
          style={{ perspective: "1600px" }}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || !ref.current) return;
            const r = ref.current.getBoundingClientRect();
            px.set((e.clientX - r.left) / r.width - 0.5);
          }}
          onPointerLeave={() => px.set(0)}
        >
          <div aria-hidden className="absolute left-1/2 top-1/2 h-[70%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-400/20 blur-[90px]" />
          <motion.div className="absolute left-[2%] top-[14%] w-[34%]" style={{ x: reduce ? 0 : sh2, rotate: -6, rotateY: 12 }}>
            <Phone src="/images/app/driver-home.webp" alt="Driver home with an in-transit trip" glow="rgba(45,212,191,0.4)" />
          </motion.div>
          <motion.div className="absolute right-[2%] top-[18%] w-[34%]" style={{ x: reduce ? 0 : sh, rotate: 6, rotateY: -12 }}>
            <Phone src="/images/app/nav-day.webp" alt="Navigation HUD with hazard marker" glow="rgba(96,165,250,0.4)" />
          </motion.div>
          <motion.div className="sp-float absolute left-1/2 top-0 z-10 w-[38%] -translate-x-1/2">
            <Phone src="/images/app/map-landslide.webp" alt="Live map with a confirmed landslide" glow="rgba(248,113,113,0.4)" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}