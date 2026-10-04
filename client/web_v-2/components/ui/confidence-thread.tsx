import { useId, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export interface ConfidenceFactor {
  key: string;
  label: string;
  /** 0..1 importance of this factor. */
  weight: number;
  /** 0..1 how much this factor supports confidence. */
  contribution: number;
  note?: string;
}

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

function Thread({ value, ticks, className }: { value: number; ticks: number; className?: string }) {
  const filled = Math.round(clamp01(value) * ticks);
  return (
    <span aria-hidden="true" className={cn("flex h-3 min-w-0 flex-1 gap-px", className)}>
      {Array.from({ length: ticks }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-full flex-1 rounded-[1px] transition-colors duration-200",
            i < filled ? "bg-ink" : "bg-line",
          )}
        />
      ))}
    </span>
  );
}

export interface ConfidenceThreadProps extends Omit<ComponentProps<"div">, "children"> {
  /** 0..1 */
  value: number;
  /** Accessible name, e.g. localized "Confidence". */
  label: string;
  /** Visible numeric text; defaults to percent via Intl. */
  valueText?: string;
  factors?: ConfidenceFactor[];
  /** Localized heading for the breakdown list. */
  factorsLabel?: string;
  /** Localized "weight" word used in factor aria text. */
  weightLabel?: string;
  ticks?: number;
  locale?: string;
}

export function ConfidenceThread({
  value, label, valueText, factors, factorsLabel, weightLabel, ticks = 20, locale, className, ...rest
}: ConfidenceThreadProps) {
  const id = useId();
  const v = clamp01(value);
  const pct = (n: number) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(clamp01(n));
  const text = valueText ?? pct(v);
  const hasFactors = !!factors?.length;
  return (
    <div className={cn("flex flex-col gap-2", className)} {...rest}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v * 100)}
        aria-valuetext={text}
        aria-describedby={hasFactors ? `${id}-factors` : undefined}
        className="flex items-center gap-2"
      >
        <Thread value={v} ticks={ticks} />
        <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">{text}</span>
      </div>
      {hasFactors && (
        <div id={`${id}-factors`}>
          {factorsLabel ? <p className="mb-1 text-xs font-medium text-ink-2">{factorsLabel}</p> : null}
          <ul className="flex flex-col gap-1.5">
            {factors!.map((f) => (
              <li key={f.key} className="flex flex-col gap-0.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 break-words text-ink-2">
                    {f.label}
                    {weightLabel ? <span className="text-ink-3"> · {weightLabel} {pct(f.weight)}</span> : null}
                  </span>
                  <span className="shrink-0 tabular-nums font-medium text-ink">{pct(f.contribution)}</span>
                </div>
                <Thread value={f.contribution} ticks={ticks} className="h-1.5" />
                {f.note ? <span className="break-words text-2xs text-ink-3">{f.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
