import type { ReactNode } from "react";

/**
 * Wraps the flat MapCanvas in an isometric, extruded 3D presentation:
 * a stack of offset "slab" layers behind the live card (mimicking a
 * die-cut relief map), a soft ground shadow, and a few slow drifting
 * cloud shapes floating above the white section background.
 */
export function MapShowcase({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate">
      {/* drifting clouds over the white background, sitting behind the card */}
      <div className="pointer-events-none absolute -inset-x-10 -inset-y-16 -z-10 overflow-hidden">
        <div className="cloud-drift absolute left-[-8%] top-[6%] h-40 w-[55%] rounded-full bg-white blur-3xl opacity-90" />
        <div className="cloud-drift-slow absolute right-[-10%] top-[38%] h-48 w-[60%] rounded-full bg-neutral-100 blur-3xl opacity-80" />
        <div className="cloud-drift absolute bottom-[2%] left-[18%] h-32 w-[45%] rounded-full bg-white blur-3xl opacity-70" />
      </div>

      <div className="map3d-perspective">
        <div className="map3d-card relative mx-auto" style={{ transformStyle: "preserve-3d" }}>
          {/* extruded base slabs — depth layers stacked behind the live card */}
          <div
            className="absolute inset-0 rounded-[28px] bg-neutral-300/80"
            style={{ transform: "translate3d(14px, 20px, -56px)" }}
          />
          <div
            className="absolute inset-0 rounded-[28px] bg-neutral-200/90 ring-1 ring-black/5"
            style={{ transform: "translate3d(7px, 10px, -28px)" }}
          />

          {/* live card sits on top, at full resolution */}
          <div
            className="relative rounded-[28px] ring-1 ring-black/10 shadow-[0_50px_80px_-30px_rgba(15,23,20,0.45)]"
            style={{ transform: "translate3d(0, 0, 0)" }}
          >
            {children}
          </div>
        </div>

        {/* soft contact shadow grounding the tilted slab */}
        <div className="mx-auto -mt-6 h-8 w-[80%] rounded-full bg-black/20 blur-2xl" />
      </div>
    </div>
  );
}