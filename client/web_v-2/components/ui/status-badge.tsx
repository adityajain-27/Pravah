import type { ComponentProps, SVGProps } from "react";
import { cn } from "@/lib/utils";
import { SEGMENT_STATUS_META, type SegmentStatus } from "./status-meta";

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "children"> & { status: SegmentStatus; size?: number };

/** Distinct-shape glyph per status: circle+check, triangle+dot, diamond+bar, octagon+X. Inherits currentColor. */
export function StatusGlyph({ status, size = 14, className, ...rest }: GlyphProps) {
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

export interface StatusBadgeProps extends Omit<ComponentProps<"span">, "children"> {
  status: SegmentStatus;
  /** Localized label (required; no built-in English). */
  label: string;
  size?: "sm" | "md";
}

export function StatusBadge({ status, label, size = "md", className, ...rest }: StatusBadgeProps) {
  const meta = SEGMENT_STATUS_META[status];
  return (
    <span
      data-status={status}
      className={cn(
        "relative isolate inline-flex max-w-full items-center gap-1.5 overflow-hidden rounded-chip border border-current font-medium",
        meta.className,
        size === "sm" ? "px-1.5 py-0.5 text-2xs" : "px-2 py-1 text-xs",
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 -z-10 opacity-[0.14]", `weave-${meta.weave}`)}
      />
      <StatusGlyph status={status} size={size === "sm" ? 12 : 14} />
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}
