import Image from "next/image";
import { IconArrowRight } from "./icons";

export function AppDownloadSection() {
  return (
    <section id="mobile" className="relative overflow-hidden bg-neutral-950 py-24">
      {/* ambient glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/4 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-teal-500/20 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 h-64 w-64 translate-x-1/2 rounded-full bg-teal-400/10 blur-[100px]" />
      </div>

      <div className="relative mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-14 px-6 lg:grid-cols-12 lg:gap-8 lg:px-12">
        {/* copy */}
        <div className="lg:col-span-7">
          <div className="flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-400">
            <span className="h-px w-6 bg-teal-500" />
            Field companion app
          </div>
          <h2 className="mt-4 text-[32px] font-bold leading-tight text-white sm:text-[42px]">
            Take PRAVAH with you
            <br />
            to the <span className="text-teal-400">last mile.</span>
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/65">
            Field officers, drivers and logisticians get live task
            assignments, offline-first route guidance and one-tap disruption
            reporting — right from the road.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="inline-flex items-center gap-2.5 rounded-full bg-white px-5 py-3 text-[14px] font-semibold text-neutral-900 transition-colors hover:bg-neutral-100"
            >
              <AppleMark className="h-4 w-4" />
              Download for iPhone
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2.5 rounded-full border border-white/25 px-5 py-3 text-[14px] font-semibold text-white/90 transition-colors hover:bg-white/10"
            >
              <PlayMark className="h-4 w-4" />
              Get it on Android
            </button>
          </div>

          <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-white/40">
            Android build is finishing rollout
            <IconArrowRight className="h-3 w-3" />
          </p>
        </div>

        {/* QR card */}
        <div className="lg:col-span-5">
          <div className="mx-auto flex max-w-xs items-center gap-5 rounded-[28px] bg-white/95 p-6 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur">
            <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl bg-white ring-1 ring-neutral-200">
              <Image
                src="/images/qr.jpeg"
                alt="Scan to download the PRAVAH app"
                fill
                className="object-contain p-1.5"
              />
            </div>
            <div>
              <p className="text-[13.5px] font-semibold text-neutral-900">
                Scan to download
              </p>
              <p className="mt-1 text-[12px] leading-snug text-neutral-500">
                Point your camera at the code to install PRAVAH on your
                phone.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.365 1.43c0 1.14-.468 2.198-1.24 2.98-.83.85-2.18 1.51-3.29 1.42-.14-1.1.43-2.25 1.2-3.02.83-.85 2.28-1.48 3.33-1.38zM20.6 17.24c-.44 1-.97 1.94-1.62 2.82-.9 1.23-1.84 2.46-3.32 2.49-1.44.03-1.91-.85-3.56-.85-1.66 0-2.18.83-3.54.88-1.42.05-2.5-1.33-3.42-2.55-1.86-2.5-3.28-7.06-1.37-10.15.94-1.53 2.63-2.5 4.46-2.53 1.4-.03 2.72.94 3.57.94.85 0 2.45-1.16 4.14-.99.7.03 2.67.28 3.94 2.13-.1.06-2.35 1.37-2.33 4.09.03 3.25 2.86 4.33 2.9 4.35-.02.08-.45 1.55-1.85 3.06z" />
    </svg>
  );
}

function PlayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M3.6 2.3c-.4.25-.6.68-.6 1.2v17c0 .52.22.95.6 1.2l9.65-9.7-9.65-9.7z" />
      <path d="M14.9 12l2.75-2.77-9.4-5.33 6.65 8.1zM6.25 21.1l9.4-5.33-2.75-2.77-6.65 8.1zM17.65 9.23L15 12l2.65 2.77 3.32-1.88c.6-.34.6-1.44 0-1.78l-3.32-1.88z" />
    </svg>
  );
}