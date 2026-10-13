import { PhoneFrame } from "./PhoneFrame";

const SCREENS = [
  { src: "/images/app/splash-video.webp", cap: "Opens on the road", alt: "Splash screen over road footage" },
  { src: "/images/app/login.webp", cap: "Driver or officer sign-in", alt: "Sign in as Truck Convoy Driver or Field Officer" },
  { src: "/images/app/nav-arrive.webp", cap: "Arrival time, always on screen", alt: "Navigation with arrival time and progress" },
  { src: "/images/app/report-form.webp", cap: "Severity, photo, location", alt: "Report form with severity and photo evidence" },
  { src: "/images/app/pin-road.webp", cap: "Pin the real location", alt: "Map for pinning the incident location" },
  { src: "/images/app/map-modes.webp", cap: "Day, night, rain, terrain", alt: "Map mode sheet with rain radar toggle" },
  { src: "/images/app/pin-satellite.webp", cap: "Satellite when roads vanish", alt: "Satellite view for pinning a location" },
  { src: "/images/app/splash.webp", cap: "प्रवाह · Keep supplies moving", alt: "Splash screen" },
];

const GLOWS = ["rgba(45,212,191,0.3)", "rgba(56,189,248,0.3)", "rgba(251,191,36,0.28)", "rgba(129,140,248,0.3)"];

export function ScreenGallery() {
  const loop = [...SCREENS, ...SCREENS];
  return (
    <section id="screens" className="spatial-bg relative overflow-hidden py-24 lg:py-32">
      <div className="relative z-10 mx-auto max-w-[1280px] px-5 sm:px-8">
        <span className="spatial-eyebrow">Every screen</span>
        <h2 className="spatial-title mt-5 max-w-3xl text-[clamp(34px,4.4vw,60px)]">Designed for a wet windshield and one free thumb.</h2>
        <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-white/60">
          Big targets, high contrast, a dark navigation view for night runs, and a map that stays useful when the
          signal does not. Hover to pause.
        </p>
      </div>

      <div className="gallery-wrap relative mt-14" aria-label="App screenshots">
        <div className="gallery-track gap-8 px-4 py-10">
          {loop.map((s, i) => (
            <figure
              key={`${s.src}-${i}`}
              aria-hidden={i >= SCREENS.length}
              className="gallery-card w-[210px] shrink-0 sm:w-[240px]"
              style={{ ["--ry" as string]: i % 2 ? "9deg" : "-9deg", ["--ty" as string]: i % 2 ? "26px" : "0px" }}
            >
              <PhoneFrame src={s.src} alt={s.alt} glow={GLOWS[i % GLOWS.length]} />
              <figcaption className="mt-5 text-center text-[13px] font-medium text-white/65">{s.cap}</figcaption>
            </figure>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#050b0a] to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#050b0a] to-transparent" />
      </div>
    </section>
  );
}
