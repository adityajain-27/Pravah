import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Clickable rows: put a real <button>/<a> inside a cell for keyboard access; the row itself is not focusable.

export interface TableProps extends ComponentProps<"table"> {
  density?: "compact" | "comfortable";
  /** Container class (scroll wrapper). */
  containerClassName?: string;
}

export function Table({ density = "comfortable", containerClassName, className, ...rest }: TableProps) {
  return (
    <div className={cn("relative w-full overflow-auto overscroll-contain", containerClassName)}>
      <table
        data-density={density}
        className={cn("group/table w-full border-collapse text-start text-sm", className)}
        {...rest}
      />
    </div>
  );
}

export function TableHeader({ sticky, className, ...rest }: ComponentProps<"thead"> & { sticky?: boolean }) {
  return <thead className={cn(sticky && "sticky top-0 z-10 bg-surface", className)} {...rest} />;
}

export function TableBody(props: ComponentProps<"tbody">) {
  return <tbody {...props} />;
}

export function TableRow({ selected, className, ...rest }: ComponentProps<"tr"> & { selected?: boolean }) {
  return (
    <tr
      aria-selected={selected === undefined ? undefined : selected}
      data-selected={selected ? "" : undefined}
      className={cn("border-b border-line hover:bg-sunken data-[selected]:bg-sunken data-[selected]:shadow-[inset_2px_0_0_var(--ink)]", className)}
      {...rest}
    />
  );
}

export function TableHead({ numeric, scope = "col", className, ...rest }: ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      scope={scope}
      className={cn(
        "border-b border-line-strong px-3 py-2 text-xs font-semibold text-ink-2 group-data-[density=compact]/table:py-1",
        numeric ? "text-end tabular-nums" : "text-start",
        className,
      )}
      {...rest}
    />
  );
}

export function TableCell({ numeric, className, ...rest }: ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        "break-words px-3 py-2 align-middle text-ink group-data-[density=compact]/table:py-1",
        numeric && "text-end tabular-nums",
        className,
      )}
      {...rest}
    />
  );
}
