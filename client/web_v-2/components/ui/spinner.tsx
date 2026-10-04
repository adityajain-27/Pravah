import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export interface SpinnerProps extends Omit<ComponentProps<"span">, "children"> {
  /** Localized accessible label (required). */
  label: string;
  size?: number;
}

export function Spinner({ label, size = 16, className, ...rest }: SpinnerProps) {
  return (
    <span role="status" className={cn("inline-flex items-center", className)} {...rest}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="animate-spin motion-reduce:animate-none"
      >
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
        <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
