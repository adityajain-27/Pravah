"use client";

import Image from "next/image";
import {
  IconArrowRight,
  IconCar,
  IconCompass,
  IconLayers,
  IconLocate,
  IconMapPin,
  IconMaximize,
  IconMinus,
  IconPlus,
  IconTriangleAlert,
} from "./icons";

type Marker = {
  x: number; // percent
  y: number; // percent
  kind: "confirmed" | "predicted" | "resolved" | "water" | "car";
};

const STATE_LABELS: { name: string; x: number; y: number }[] = [
  { name: "Sikkim", x: 15, y: 32 },
  { name: "Arunachal Pradesh", x: 63, y: 14 },
  { name: "Assam", x: 40, y: 46 },
  { name: "Meghalaya", x: 30, y: 63 },
  { name: "Nagaland", x: 64, y: 55 },
  { name: "Manipur", x: 60, y: 68 },
  { name: "Tripura", x: 30, y: 80 },
  { name: "Mizoram", x: 47, y: 87 },
];

const MARKERS: Marker[] = [
  { x: 51, y: 43, kind: "confirmed" },
  { x: 27, y: 47, kind: "predicted" },
  { x: 58, y: 43, kind: "water" },
  { x: 33, y: 71, kind: "predicted" },
  { x: 27, y: 74, kind: "confirmed" },
  { x: 62, y: 64, kind: "confirmed" },
  { x: 19, y: 46, kind: "resolved" },
  { x: 47, y: 55, kind: "car" },
  { x: 39, y: 38, kind: "car" },
];

const dotStyles: Record<Marker["kind"], string> = {
  confirmed: "bg-red-500",
  predicted: "bg-amber-500",
  resolved: "bg-emerald-500",
  water: "bg-sky-500",
  car: "bg-neutral-700",
};

function MarkerIcon({ kind }: { kind: Marker["kind"] }) {
  if (kind === "car") {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-neutral-700 shadow ring-1 ring-black/5">
        <IconCar className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span
      className={`flex h-6 w-6 items-center justify-center rounded-full text-white shadow-lg ring-2 ring-white ${dotStyles[kind]}`}
    >
      <IconTriangleAlert className="h-3.5 w-3.5" />
    </span>
  );
}

export function MapCanvas({
  variant = "compact",
}: {
  variant?: "compact" | "full";
}) {
  const isFull = variant === "full";

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[28px] bg-neutral-900 ${
        isFull ? "h-[560px] lg:h-[620px]" : "h-[340px] sm:h-[400px]"
      }`}
      // NOTE for integration: this element is the mount point for the real
      // 3D map. Swap the <Image> + overlay layers below for the map canvas —
      // the markers / legend / controls are laid out to sit on top of it.
      id="pravah-map-canvas"
    >
      <Image
        src="/images/map-terrain.jpg"
        alt="North East India terrain"
        fill
        className="object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/30" />
      {/* cloud vignette */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-10 bottom-0 h-40 w-2/3 rounded-full bg-white/70 blur-3xl" />
        <div className="absolute -right-10 top-0 h-32 w-1/2 rounded-full bg-white/40 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-24 w-2/3 rounded-full bg-white/50 blur-3xl" />
      </div>

      {/* state labels */}
      {STATE_LABELS.map((s) => (
        <span
          key={s.name}
          className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-[11px] font-medium tracking-wide text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)] sm:text-[12.5px]"
          style={{ left: `${s.x}%`, top: `${s.y}%` }}
        >
          {s.name}
        </span>
      ))}

      {/* markers */}
      {MARKERS.map((m, i) => (
        <div
          key={i}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${m.x}%`, top: `${m.y}%` }}
        >
          <MarkerIcon kind={m.kind} />
        </div>
      ))}

      {/* radar pulse under the headline landslide marker */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: "51%", top: "43%" }}
      >
        <span className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-red-500/30" />
      </div>

      {/* callout bubble */}
      <div
        className="absolute flex -translate-y-full items-center gap-2 rounded-full bg-neutral-900/90 py-1.5 pl-3 pr-2 text-white shadow-lg ring-1 ring-white/10 backdrop-blur"
        style={{ left: "53%", top: "40%" }}
      >
        <IconTriangleAlert className="h-3.5 w-3.5 text-red-400" />
        <span className="text-[11.5px] font-medium whitespace-nowrap">
          Landslide · NH-208 · Kohima
        </span>
        <IconArrowRight className="h-3 w-3 text-white/70" />
      </div>

      {isFull && (
        <>
          {/* zoom / layer controls, top-left */}
          <div className="absolute left-4 top-4 flex flex-col gap-2">
            {[IconPlus, IconMinus, IconLocate, IconLayers].map((Ico, i) => (
              <button
                key={i}
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-neutral-700 shadow-md ring-1 ring-black/5 transition hover:bg-neutral-50"
              >
                <Ico className="h-4 w-4" />
              </button>
            ))}
          </div>

          {/* layers / compass / fullscreen, bottom-right */}
          <div className="absolute bottom-20 right-4 flex flex-col gap-2">
            {[IconLayers, IconCompass, IconMaximize].map((Ico, i) => (
              <button
                key={i}
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-neutral-700 shadow-md ring-1 ring-black/5 transition hover:bg-neutral-50"
              >
                <Ico className="h-4 w-4" />
              </button>
            ))}
          </div>

          {/* region info card, bottom-left */}
          <div className="absolute bottom-4 left-4 flex items-center gap-3 rounded-2xl bg-white/95 p-3 pr-5 shadow-lg ring-1 ring-black/5 backdrop-blur">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <IconMapPin className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[13px] font-semibold text-neutral-900">
                North East Region
              </p>
              <p className="text-[11.5px] text-neutral-500">
                7 states · 6,37,000 km²
              </p>
            </div>
          </div>

          {/* legend bar, bottom */}
          <div className="absolute bottom-4 right-4 hidden items-center gap-4 rounded-2xl bg-white/95 px-4 py-2.5 text-[11px] font-medium text-neutral-600 shadow-lg ring-1 ring-black/5 backdrop-blur md:flex">
            <LegendDot color="bg-red-500" label="Confirmed" />
            <LegendDot color="bg-amber-500" label="Predicted" />
            <LegendDot color="bg-amber-300" label="Unverified" />
            <LegendDot color="bg-emerald-500" label="Resolved" />
            <LegendLine color="bg-red-500" label="Affected road" />
            <LegendLine color="bg-emerald-500" label="Active route" />
            <LegendLine color="bg-neutral-400" dashed label="Alt. route" />
          </div>
        </>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function LegendLine({
  color,
  label,
  dashed,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5">
      {dashed ? (
        <span className="flex w-4 items-center gap-[3px]">
          <span className={`h-[2px] w-1.5 ${color}`} />
          <span className={`h-[2px] w-1.5 ${color}`} />
        </span>
      ) : (
        <span className={`h-[2px] w-4 ${color}`} />
      )}
      {label}
    </span>
  );
}
