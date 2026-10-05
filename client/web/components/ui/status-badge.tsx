import type { ComponentProps, SVGProps } from "react";
import { cn } from "@/lib/utils";
import type { SegmentStatus } from "@/lib/types/api";

// Severity is never color-only: each status also has its own glyph shape and a text label.
const META: Record<SegmentStatus, { label: string; className: string }> = {
  open: { label: "Open", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  soft_avoid: { label: "Soft avoid", className: "bg-amber-500/15 text-amber-300 ring-amber-500/30" },
  heavy_avoid: { label: "Heavy avoid", className: "bg-orange-500/15 text-orange-300 ring-orange-500/30" },
  impassable: { label: "Impassable", className: "bg-rose-500/15 text-rose-300 ring-rose-500/30" },
};

/** Circle+check, triangle+dot, diamond+bar, octagon+X. Inherits currentColor. */
export function StatusGlyph({
  status,
  size = 13,
  className,
  ...rest
}: Omit<SVGProps<SVGSVGElement>, "children"> & { status: SegmentStatus; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0", className)}
      {...rest}
    >
      {status === "open" && (
        <>
          <circle cx="8" cy="8" r="6.5" />
          <path d="M5 8.2l2.1 2.1L11 6" />
        </>
      )}
      {status === "soft_avoid" && (
        <>
          <path d="M8 1.8L14.6 13.5H1.4z" />
          <circle cx="8" cy="10.6" r="0.6" fill="currentColor" />
          <path d="M8 6v2.6" />
        </>
      )}
      {status === "heavy_avoid" && (
        <>
          <path d="M8 1L15 8L8 15L1 8z" />
          <path d="M5.2 8h5.6" strokeWidth={2.2} />
        </>
      )}
      {status === "impassable" && (
        <>
          <path d="M5.2 1.2h5.6l4 4v5.6l-4 4H5.2l-4-4V5.2z" />
          <path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" />
        </>
      )}
    </svg>
  );
}

export function StatusBadge({
  status,
  label,
  className,
  ...rest
}: Omit<ComponentProps<"span">, "children"> & { status: SegmentStatus; label?: string }) {
  const meta = META[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        meta.className,
        className,
      )}
      {...rest}
    >
      <StatusGlyph status={status} />
      <span className="min-w-0 break-words">{label ?? meta.label}</span>
    </span>
  );
}
