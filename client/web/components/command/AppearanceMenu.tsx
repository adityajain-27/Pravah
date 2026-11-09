"use client";

import { useEffect, useRef, useState } from "react";
import { useAppearance, type Bg, type Density, type Width } from "@/store/appearanceStore";

const BG_OPTIONS: { id: Bg; label: string; swatch: string }[] = [
  { id: "mist", label: "Mist", swatch: "radial-gradient(120% 90% at 10% 0%, #bfeee3, transparent 60%), radial-gradient(90% 80% at 100% 0%, #cfe6f7, transparent 60%), #f2f5f3" },
  { id: "terrain", label: "Terrain", swatch: "repeating-radial-gradient(circle at 30% 70%, rgba(12,32,28,.18) 0 1px, transparent 1px 9px), #eef2ef" },
  { id: "aurora", label: "Aurora", swatch: "radial-gradient(60% 60% at 20% 30%, #5fe0c5, transparent 70%), radial-gradient(60% 60% at 80% 20%, #8db8ff, transparent 70%), radial-gradient(60% 60% at 60% 90%, #c3b2ff, transparent 70%), #eef3f1" },
  { id: "grid", label: "Grid", swatch: "radial-gradient(circle at 1px 1px, rgba(12,32,28,.3) 1px, transparent 1.4px) 0 0/8px 8px, #f4f6f4" },
  { id: "dusk", label: "Dusk", swatch: "linear-gradient(180deg, #e0e9f0, #eef2ef 55%, #f3f1ea)" },
  { id: "paper", label: "Paper", swatch: "#f6f7f5" },
];

const WIDTH_OPTIONS: { id: Width; label: string }[] = [
  { id: "focused", label: "Focused" },
  { id: "standard", label: "Standard" },
  { id: "wide", label: "Wide" },
  { id: "full", label: "Full" },
];

const DENSITY_OPTIONS: { id: Density; label: string }[] = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" },
];

export function AppearanceMenu() {
  const { bg, density, width, set, reset, hydrate } = useAppearance();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { hydrate(); }, [hydrate]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Appearance"
        aria-expanded={open}
        title="Appearance"
        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${open ? "bg-white/15 text-white" : "text-white/45 hover:bg-white/10 hover:text-white"}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="13.5" cy="6.5" r="1" /><circle cx="17.5" cy="10.5" r="1" /><circle cx="8.5" cy="7.5" r="1" /><circle cx="6.5" cy="12.5" r="1" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.5 1.5-1.5H16c3.3 0 6-2.7 6-6 0-4.4-4.5-8-10-8z" />
        </svg>
      </button>

      {open && (
        <div className="ix-menu" role="dialog" aria-label="Appearance settings">
          <h4>Background</h4>
          <div className="ix-swatch-grid">
            {BG_OPTIONS.map((o) => (
              <button key={o.id} className="ix-swatch" aria-pressed={bg === o.id} onClick={() => set({ bg: o.id })}>
                <i style={{ background: o.swatch }} />
                {o.label}
              </button>
            ))}
          </div>

          <h4>Layout width</h4>
          <div className="ix-opt-row">
            {WIDTH_OPTIONS.map((o) => (
              <button key={o.id} aria-pressed={width === o.id} onClick={() => set({ width: o.id })}>{o.label}</button>
            ))}
          </div>

          <h4>Density</h4>
          <div className="ix-opt-row">
            {DENSITY_OPTIONS.map((o) => (
              <button key={o.id} aria-pressed={density === o.id} onClick={() => set({ density: o.id })}>{o.label}</button>
            ))}
          </div>

          <button onClick={reset} className="mt-4 w-full text-center text-[12px] font-semibold text-[#6b7873] hover:text-[#0c1a17]">Reset to default</button>
        </div>
      )}
    </div>
  );
}