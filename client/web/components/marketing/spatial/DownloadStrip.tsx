"use client";

import Image from "next/image";
import { motion } from "framer-motion";

const APK = "https://github.com/adityajain-27/Pravah/releases/latest/download/app-release.apk";

/** One compact row for the field app: the web platform is the star, the app is the companion. */
export function DownloadStrip() {
  return (
    <section id="mobile" className="sp-aurora relative overflow-hidden px-5 py-14 sm:px-8 sm:py-16">
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="sp-glass sp-card relative mx-auto flex max-w-[1080px] flex-col items-center gap-7 rounded-[28px] p-7 text-center sm:flex-row sm:p-9 sm:text-left"
      >
        <img src="/images/pravah-logo.png" alt="" width={56} height={56} className="h-14 w-auto shrink-0 drop-shadow-[0_2px_10px_rgba(20,184,153,0.45)]" />
        <div className="min-w-0 flex-1">
          <h3 className="sp-disp text-[clamp(22px,2.6vw,32px)] font-bold leading-tight tracking-tight text-white">Take PRAVAH to the road.</h3>
          <p className="mt-1.5 text-[14.5px] text-white/55">Android app for drivers and field officers. Works offline.</p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <a href={APK} className="sp-btn inline-flex items-center gap-2 rounded-full px-6 py-3 text-[14.5px] font-semibold">Download APK</a>
          <span className="relative hidden h-[72px] w-[72px] overflow-hidden rounded-xl bg-white p-1 sm:block">
            <Image src="/images/qr.png" alt="QR code for the Pravah APK" fill sizes="72px" className="object-contain p-1" />
          </span>
        </div>
      </motion.div>
    </section>
  );
}