import Image from "next/image";
import Link from "next/link";

const APK_URL =
  "https://expo.dev/artifacts/eas/XdLZU-6AVD1-BlGaR0R1liTWJNEUDwLXW_RK-E1wKqo.apk";

export function AppDownloadSection() {
  return (
    <section id="mobile" className="relative overflow-hidden bg-neutral-950 py-24 lg:py-32">
      {/* atmospheric backdrop */}
      <div className="pointer-events-none absolute inset-0">
        <Image
          src="/images/app-banner-truck.png"
          alt=""
          fill
          className="object-cover object-[30%_center] opacity-[0.16]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/85 to-neutral-950" />
        <div className="absolute inset-0 bg-gradient-to-b from-neutral-950 via-transparent to-neutral-950" />
        <div className="absolute left-1/3 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-teal-500/10 blur-[110px]" />
      </div>

      <div className="relative mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-16 px-6 lg:grid-cols-12 lg:gap-8 lg:px-12">
        {/* copy */}
        <div className="lg:col-span-6">
          <div className="flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-400">
            <span className="h-px w-6 bg-teal-500" />
            Field companion app
          </div>
          <h2 className="mt-4 text-[32px] font-bold leading-tight text-white sm:text-[44px]">
            Take PRAVAH with you
            <br />
            to the <span className="text-teal-400">last mile.</span>
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-white/60">
            Field officers, drivers and logisticians get live task
            assignments, offline-first route guidance and one-tap disruption
            reporting — right from the road.
          </p>

          {/* CTA row: download + QR, as one unit */}
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              href={APK_URL}
              className="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3.5 text-[15px] font-semibold text-neutral-900 transition-transform hover:scale-[1.03]"
            >
              <AndroidMark className="h-5 w-5" />
              Download APK
              <DownloadIcon className="h-4 w-4" />
            </Link>

            <Link
              href={APK_URL}
              className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 pr-4 backdrop-blur transition-colors hover:border-teal-400/40 hover:bg-white/[0.07]"
            >
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white">
                <Image src="/images/qr.png" alt="Scan to download the PRAVAH app" fill className="object-contain p-1" />
              </div>
              <div>
                <p className="text-[12.5px] font-semibold text-white">Scan to install</p>
                <p className="mt-0.5 text-[11px] text-white/45">Android · Free download</p>
              </div>
            </Link>
          </div>
        </div>

        {/* real app screens, fanned out */}
        <div className="relative lg:col-span-6">
          <div className="relative mx-auto h-[460px] w-full max-w-[520px] sm:h-[520px]">
            <ScreenCard
              src="/images/app-screen-alert.png"
              label="Disruption alert"
              className="left-[6%] top-[10%] w-[38%] -rotate-[13deg] z-10 opacity-90"
            />
            <ScreenCard
              src="/images/app-screen-routes.png"
              label="Route comparison"
              className="left-[20%] top-0 w-[42%] -rotate-[5deg] z-20"
            />
            <ScreenCard
              src="/images/app-screen-navhud.png"
              label="Nav HUD"
              className="right-[20%] top-[2%] w-[42%] rotate-[7deg] z-20"
            />
            <ScreenCard
              src="/images/app-screen-cockpit.png"
              label="Pre-trip cockpit"
              className="right-[6%] top-[12%] w-[38%] rotate-[14deg] z-10 opacity-90"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function ScreenCard({
  src,
  label,
  className,
}: {
  src: string;
  label: string;
  className: string;
}) {
  return (
    <div
      className={`group absolute overflow-hidden rounded-[20px] ring-1 ring-white/10 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.8)] transition-all duration-300 ease-out hover:z-30 hover:-translate-y-3 hover:rotate-0 hover:scale-[1.05] ${className}`}
    >
      <Image
        src={src}
        alt={label}
        width={269}
        height={604}
        className="h-auto w-full"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
        <p className="text-[10.5px] font-medium text-white">{label}</p>
      </div>
    </div>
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