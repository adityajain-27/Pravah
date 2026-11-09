"use client";

import type { ReactNode } from "react";
import { CommandNav } from "@/components/command/CommandNav";

type Tone = "teal" | "red" | "amber" | "sky" | "violet" | "slate" | "green";
export const TONE: Record<Tone, string> = {
  teal: "#0f9f86",
  red: "#d92d20",
  amber: "#d97706",
  sky: "#0284c7",
  violet: "#7c3aed",
  slate: "#64748b",
  green: "#16a34a",
};

/** Full interior page: nav, backdrop, header, content. One place to keep every page consistent. */
export function PageShell({
  title, subtitle, eyebrow, live = true, actions, width = "base", children,
}: {
  title: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  live?: boolean;
  actions?: ReactNode;
  width?: "narrow" | "base" | "wide";
  children: ReactNode;
}) {
  return (
    <div className="bg-command ix-root flex min-h-dvh flex-col">
      <CommandNav />
      <main className={`ix-page ix-w-${width} flex-1`}>
        <header className="ix-head">
          <div className="min-w-0">
            {eyebrow && (
              <span className="ix-eyebrow"><i className={live ? "" : "is-off"} />{eyebrow}</span>
            )}
            <h1 className="ix-title">{title}</h1>
            {subtitle && <p className="ix-sub">{subtitle}</p>}
          </div>
          {actions && <div className="ix-actions">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  );
}

export function Surface({ children, className = "", pad = false }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={`ix-surface ${pad ? "ix-surface-pad" : ""} ${className}`}>{children}</section>;
}

export function SurfaceHead({ title, hint, right }: { title: ReactNode; hint?: ReactNode; right?: ReactNode }) {
  return (
    <div className="ix-surface-head">
      <div className="min-w-0">
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export function StatStrip({ children, cols = 4 }: { children: ReactNode; cols?: number }) {
  return <div className="ix-stats" style={{ ["--cols" as string]: cols }}>{children}</div>;
}

export function Stat({ label, value, unit, sub, tone }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: Tone }) {
  return (
    <div className="ix-stat" style={tone ? { ["--tone" as string]: TONE[tone] } : undefined}>
      <div className="ix-stat-label">{label}</div>
      <div className="ix-stat-value">{value}{unit && <small>{unit}</small>}</div>
      {sub != null && <div className="ix-stat-sub">{sub}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  options, value, onChange, label,
}: { options: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="ix-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count != null && <span>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Chip({ tone = "slate", color, children, dot = true }: { tone?: Tone; color?: string; children: ReactNode; dot?: boolean }) {
  return (
    <span className="ix-chip" style={{ ["--c" as string]: color ?? TONE[tone] }}>
      {dot && <i />}
      {children}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="ix-field">
      <span className="ix-label">{label}{hint != null && <em>{hint}</em>}</span>
      {children}
    </label>
  );
}

export function Empty({ title, hint, icon, action }: { title: string; hint?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="ix-empty">
      <span className="ix-empty-ic">
        {icon ?? (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12c3-4 6-6 9-6s5 2 9 6M3 18c3-3 6-4 9-4s5 1 9 4" /></svg>
        )}
      </span>
      <h3>{title}</h3>
      {hint && <p className="max-w-sm">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function RowSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="ix-list" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="ix-row" style={{ animation: "none" }}>
          <div className="ix-skel h-10 w-10 shrink-0" />
          <div className="flex-1 space-y-2"><div className="ix-skel h-3.5 w-1/3" /><div className="ix-skel h-3 w-1/2" /></div>
        </div>
      ))}
    </div>
  );
}

export function ErrorBar({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="ix-alert" role="alert">
      <span>{message}</span>
      {onRetry && <button onClick={onRetry}>Retry</button>}
    </div>
  );
}