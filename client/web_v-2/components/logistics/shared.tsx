"use client";

// Small building blocks shared by the logistics screens: data hook, API error
// mapping, state chips (icon + label, never colour alone), pager, place picker.

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertDiamondIcon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  ShippingTruck01Icon,
  TruckIcon,
  UserCheck01Icon,
  Wrench01Icon,
  WifiDisconnected01Icon,
} from "@hugeicons/core-free-icons";
import { ApiError } from "@/lib/api/http";
import { errorKind } from "@/lib/api/errorKind";
import { usePlaceSearch } from "@/components/shell/PlaceSearch";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useAuthStore } from "@/store/authStore";
import { SHIPMENT_CREATE_ROLES, VEHICLE_CREATE_ROLES, type Role } from "@/lib/roles";
import { useAnnounce } from "@/components/ui/live-region";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { PlaceResult } from "@/lib/api/geocode";
import type { CommodityType, RoutePriority, ShipmentStatus, TripStatus, VehicleStatus } from "@/lib/types/api";

// ---- geography ------------------------------------------------------------
/** Same box the geocoder is biased to (lib/api/geocode.ts). */
export const NER_BOUNDS = { minLat: 21.5, maxLat: 29.5, minLng: 87.5, maxLng: 97.5 };
export function inNer(lat: number, lng: number): boolean {
  return lat >= NER_BOUNDS.minLat && lat <= NER_BOUNDS.maxLat && lng >= NER_BOUNDS.minLng && lng <= NER_BOUNDS.maxLng;
}

export type Picked = { lat: number; lng: number; label: string };

// ---- errors ---------------------------------------------------------------
export { errorKind };

export function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

export function ApiErrorState({
  error,
  onRetry,
  className,
  titleKey,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
  titleKey?: string;
}) {
  const c = useT("common");
  const t = useT("logistics");
  const kind = errorKind(error);
  const detail = error instanceof ApiError && kind === "generic" ? error.message : null;
  return (
    <ErrorState
      kind={kind}
      className={className}
      title={titleKey ? t(titleKey) : c(`states.error.${kind}.title`)}
      body={
        <>
          {c(`states.error.${kind}.body`)}
          {detail ? <span className="mt-1 block text-ink-3">{detail}</span> : null}
        </>
      }
      onRetry={onRetry}
      retryLabel={c("actions.retry")}
    />
  );
}

// ---- data hook ------------------------------------------------------------
export type Resource<T> = {
  data: T | null;
  error: unknown;
  /** True while a fetch is in flight (data from the previous fetch stays available). */
  loading: boolean;
  reload: () => void;
  mutate: (fn: (prev: T | null) => T | null) => void;
};

/** Fetch on mount and whenever `fetcher` changes; keeps the last good data on error. */
export function useResource<T>(fetcher: (() => Promise<T>) | null): Resource<T> {
  const [state, setState] = useState<{ data: T | null; error: unknown; settled: { f: unknown; tick: number } | null }>({
    data: null,
    error: null,
    settled: null,
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!fetcher) return;
    let live = true;
    fetcher().then(
      (data) => {
        if (live) setState({ data, error: null, settled: { f: fetcher, tick } });
      },
      (error: unknown) => {
        if (live) setState((s) => ({ data: s.data, error, settled: { f: fetcher, tick } }));
      },
    );
    return () => {
      live = false;
    };
  }, [fetcher, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  const mutate = useCallback((fn: (prev: T | null) => T | null) => setState((s) => ({ ...s, data: fn(s.data) })), []);
  const loading = fetcher !== null && !(state.settled && state.settled.f === fetcher && state.settled.tick === tick);
  return { data: state.data, error: state.error, loading, reload, mutate };
}

// ---- state chips ----------------------------------------------------------
type Tone = "neutral" | "info" | "warn" | "danger" | "ok";
const TONE: Record<Tone, string> = {
  neutral: "text-ink-2 bg-sunken border-line-strong",
  info: "text-info bg-sunken border-info/40",
  warn: "text-warn bg-sunken border-warn/40",
  danger: "text-danger bg-sunken border-danger/40",
  ok: "text-sev-open-fg bg-sunken border-sev-open-fg/40",
};

export function StateChip({ icon, label, tone = "neutral", className }: { icon: IconSvgElement; label: string; tone?: Tone; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-chip border px-2 py-1 text-xs font-medium", TONE[tone], className)}>
      <HugeiconsIcon icon={icon} size={14} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}

export const SHIPMENT_STATUS_META: Record<ShipmentStatus, { icon: IconSvgElement; tone: Tone }> = {
  pending: { icon: Clock01Icon, tone: "neutral" },
  assigned: { icon: UserCheck01Icon, tone: "info" },
  in_transit: { icon: ShippingTruck01Icon, tone: "info" },
  delivered: { icon: CheckmarkCircle02Icon, tone: "ok" },
  cancelled: { icon: Cancel01Icon, tone: "danger" },
};

export const TRIP_STATUS_META: Record<TripStatus, { icon: IconSvgElement; tone: Tone }> = {
  assigned: { icon: UserCheck01Icon, tone: "info" },
  in_transit: { icon: ShippingTruck01Icon, tone: "info" },
  delayed: { icon: AlertDiamondIcon, tone: "warn" },
  delivered: { icon: CheckmarkCircle02Icon, tone: "ok" },
};

export const VEHICLE_STATUS_META: Record<VehicleStatus, { icon: IconSvgElement; tone: Tone }> = {
  available: { icon: CheckmarkCircle02Icon, tone: "ok" },
  on_trip: { icon: TruckIcon, tone: "info" },
  maintenance: { icon: Wrench01Icon, tone: "warn" },
  offline: { icon: WifiDisconnected01Icon, tone: "neutral" },
};

export function ShipmentStatusChip({ status }: { status: ShipmentStatus }) {
  const t = useT("logistics");
  const m = SHIPMENT_STATUS_META[status];
  return <StateChip icon={m.icon} tone={m.tone} label={t(`shipmentStatus.${status}`)} />;
}
export function TripStatusChip({ status }: { status: TripStatus }) {
  const t = useT("logistics");
  const m = TRIP_STATUS_META[status];
  return <StateChip icon={m.icon} tone={m.tone} label={t(`tripStatus.${status}`)} />;
}
export function VehicleStatusChip({ status }: { status: VehicleStatus }) {
  const t = useT("logistics");
  const m = VEHICLE_STATUS_META[status];
  return <StateChip icon={m.icon} tone={m.tone} label={t(`vehicleStatus.${status}`)} />;
}

// ---- formatting -----------------------------------------------------------
export function nz(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtDuration(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return null;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// ---- pager ----------------------------------------------------------------
export function Pager({
  page,
  pages,
  total,
  busy,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  busy?: boolean;
  onPage: (p: number) => void;
}) {
  const t = useT("logistics");
  const c = useT("common");
  const announce = useAnnounce();
  const go = (p: number) => {
    onPage(p);
    announce(t("pager.page", { page: p, pages }));
  };
  return (
    <nav aria-label={t("pager.label")} className="flex flex-wrap items-center justify-between gap-2 px-1 py-2 text-sm text-ink-2">
      <p aria-live="polite" className="min-w-0 break-words">
        {t("pager.summary", { page, pages: Math.max(pages, 1), total })}
      </p>
      <div className="flex items-center gap-2">
        {busy ? <Spinner label={c("states.loading")} /> : null}
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => go(page - 1)}>
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} aria-hidden="true" className="rtl:rotate-180" />
          {t("pager.prev")}
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => go(page + 1)}>
          {t("pager.next")}
          <HugeiconsIcon icon={ArrowRight01Icon} size={16} aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      </div>
    </nav>
  );
}

// ---- place picker ---------------------------------------------------------
export function PlacePicker({
  label,
  value,
  onChange,
  error,
  hint,
  required,
}: {
  label: string;
  value: Picked | null;
  onChange: (p: Picked | null) => void;
  error?: ReactNode;
  hint?: ReactNode;
  required?: boolean;
}) {
  const t = useT("logistics");
  const c = useT("common");
  const uid = useId();
  const announce = useAnnounce();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { results, status } = usePlaceSearch(value ? "" : query);
  const listId = `${uid}-list`;
  const showList = open && !value && query.trim().length >= 3;

  useEffect(() => {
    if (status === "done") announce(results.length ? t("place.results", { count: results.length }) : t("place.none"));
  }, [status, results.length, announce, t]);

  function choose(p: PlaceResult) {
    onChange({ lat: p.lat, lng: p.lon, label: p.label });
    setQuery("");
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i + 1) % results.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (i <= 0 ? results.length - 1 : i - 1) : -1));
    } else if (e.key === "Enter" && showList && active >= 0 && results[active]) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label htmlFor={`${uid}-input`} className="text-sm font-medium text-ink">
        {label}
        {required ? <span aria-hidden="true" className="text-brand"> *</span> : null}
      </label>
      {value ? (
        <div className="flex items-start justify-between gap-2 rounded-control border border-line-strong bg-sunken px-3 py-2">
          <p className="min-w-0 break-words text-sm text-ink">
            {value.label}
            <span className="mt-0.5 block text-xs tabular-nums text-ink-3">
              {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
            </span>
          </p>
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            {c("actions.clear")}
            <span className="sr-only"> {label}</span>
          </Button>
        </div>
      ) : (
        <div className="relative">
          <input
            id={`${uid}-input`}
            type="search"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? `${uid}-opt-${active}` : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${uid}-err` : hint ? `${uid}-hint` : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={t("place.placeholder")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="min-h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-focus aria-invalid:border-danger pointer-coarse:min-h-11"
          />
          {status === "loading" && query.trim().length >= 3 ? (
            <Spinner label={t("place.searching")} className="absolute end-3 top-1/2 -translate-y-1/2" />
          ) : null}
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            hidden={!showList}
            className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-panel border border-line border-t-2 border-t-brand bg-surface p-1 shadow-pop"
          >
            {status === "done" && results.length === 0 ? <li role="presentation" className="px-3 py-2 text-sm text-ink-2">{t("place.none")}</li> : null}
            {status === "error" ? <li role="presentation" className="px-3 py-2 text-sm text-danger">{t("place.error")}</li> : null}
            {status === "loading" && results.length === 0 ? <li role="presentation" className="px-3 py-2 text-sm text-ink-2">{t("place.searching")}</li> : null}
            {status !== "error"
              ? results.map((p, i) => (
                  <li
                    key={`${p.lat},${p.lon},${i}`}
                    id={`${uid}-opt-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(p)}
                    className={cn("cursor-pointer break-words rounded-chip px-3 py-2 text-sm text-ink pointer-coarse:min-h-11", i === active && "bg-sunken ring-2 ring-inset ring-focus")}
                  >
                    {p.label}
                  </li>
                ))
              : null}
          </ul>
        </div>
      )}
      {hint && !error ? <p id={`${uid}-hint`} className="text-xs text-ink-3">{hint}</p> : null}
      {error ? <p id={`${uid}-err`} className="text-xs font-medium text-danger">{error}</p> : null}
    </div>
  );
}

// ---- roles & notifications -------------------------------------------------
// Role lists live in lib/roles.ts; DISPATCH_ROLES == SHIPMENT_CREATE_ROLES == TRIP_ASSIGN_ROLES.
export const DISPATCH_ROLES: readonly Role[] = SHIPMENT_CREATE_ROLES;
export const FLEET_MANAGER_ROLES: readonly Role[] = VEHICLE_CREATE_ROLES;

export function useRole(): Role | null {
  return useAuthStore((s) => s.user?.role ?? null);
}

export function useNotify() {
  const t = useT("logistics");
  return useCallback(
    (tone: "success" | "danger" | "warn" | "info", title: string, description?: string) =>
      toast({ tone, title, description, toneLabel: t(`tone.${tone}`) }),
    [t],
  );
}

export const COMMODITIES: CommodityType[] = ["medicine", "essential_food", "fuel", "agri_perishable", "construction", "general"];
export const PRIORITIES: RoutePriority[] = ["emergency", "essential", "general"];

export function coordText(p: { lat: number; lng: number } | null | undefined): string {
  return p ? `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}` : "\u2014";
}
