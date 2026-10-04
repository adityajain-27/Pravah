import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const panelVariants = cva(
  "group relative flex min-h-0 flex-col overflow-hidden rounded-panel border border-line bg-surface text-ink shadow-float",
  {
    variants: { density: { compact: "text-sm", comfortable: "text-base" } },
    defaultVariants: { density: "comfortable" },
  },
);

export interface PanelProps extends ComponentProps<"section">, VariantProps<typeof panelVariants> {
  /** Show the woven gamosa edge along the top. */
  rail?: boolean;
  /** Optional header slot (use PanelHeader). */
  header?: React.ReactNode;
}

export function Panel({ density, rail, header, className, children, ...rest }: PanelProps) {
  return (
    <section data-density={density ?? "comfortable"} className={cn(panelVariants({ density }), className)} {...rest}>
      {rail ? <div aria-hidden="true" className="weave-rail shrink-0" /> : null}
      {header}
      {children}
    </section>
  );
}

export function PanelHeader({ className, ...rest }: ComponentProps<"header">) {
  return (
    <header
      className={cn(
        "flex shrink-0 items-start justify-between gap-2 border-b border-line px-3 py-2 group-data-[density=compact]:py-1.5",
        className,
      )}
      {...rest}
    />
  );
}

/** Scroll body: overscroll-contain so wheel/touch scroll never leaks to the map underneath. */
export function PanelBody({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3", className)} {...rest} />;
}
