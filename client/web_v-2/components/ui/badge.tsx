import type { ComponentProps, ReactNode, SVGProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1 rounded-chip border px-1.5 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        neutral: "border-line bg-sunken text-ink-2",
        outline: "border-line-strong bg-transparent text-ink",
        info: "border-info/40 bg-info/10 text-info",
        success: "border-sev-open-fg sev-open",
        warn: "border-sev-soft-fg sev-soft",
        danger: "border-sev-block-fg sev-block",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export interface BadgeProps extends ComponentProps<"span">, VariantProps<typeof badgeVariants> {
  /** Decorative icon slot (rendered aria-hidden). */
  icon?: ReactNode;
}

export function Badge({ variant, icon, className, children, ...rest }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...rest}>
      {icon ? <span aria-hidden="true" className="inline-flex shrink-0">{icon}</span> : null}
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

export const ALERT_SEVERITIES = ["info", "warning", "critical", "emergency"] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

function SeverityGlyph({ severity, size = 14 }: { severity: AlertSeverity; size?: number }) {
  const p: SVGProps<SVGSVGElement> = {
    width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor",
    strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: "false",
    className: "shrink-0",
  };
  switch (severity) {
    case "info": // square with i
      return (<svg {...p}><rect x="1.8" y="1.8" width="12.4" height="12.4" rx="1" /><path d="M8 7.2v4" /><circle cx="8" cy="4.9" r="0.5" fill="currentColor" /></svg>);
    case "warning": // flag/pennant
      return (<svg {...p}><path d="M3 14V2M3 2.5h9l-2.2 3L12 8.5H3" /></svg>);
    case "critical": // hexagon with bar
      return (<svg {...p}><path d="M4.5 1.8h7L15 8l-3.5 6.2h-7L1 8z" /><path d="M8 5v3.4" /><circle cx="8" cy="10.8" r="0.5" fill="currentColor" /></svg>);
    case "emergency": // concentric ring + solid core
      return (<svg {...p}><circle cx="8" cy="8" r="6.5" /><circle cx="8" cy="8" r="3" fill="currentColor" /></svg>);
  }
}

const severityClass: Record<AlertSeverity, string> = {
  info: "border-line-strong bg-sunken text-ink-2",
  warning: "border-gold/60 bg-gold/15 text-ink",
  critical: "border-ink bg-sunken text-ink border-2",
  emergency: "border-ink bg-ink text-on-ink",
};

export interface SeverityBadgeProps extends Omit<ComponentProps<"span">, "children"> {
  severity: AlertSeverity;
  /** Localized label (required). */
  label: string;
}

/** Alert/disruption severity. Distinct from road SegmentStatus: ink/gold neutrals, never brand red. */
export function SeverityBadge({ severity, label, className, ...rest }: SeverityBadgeProps) {
  return (
    <span
      data-severity={severity}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-control border px-1.5 py-0.5 text-xs font-semibold",
        severityClass[severity],
        className,
      )}
      {...rest}
    >
      <SeverityGlyph severity={severity} />
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}

export { badgeVariants };
