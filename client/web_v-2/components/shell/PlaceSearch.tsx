"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { searchPlaces, type PlaceResult } from "@/lib/api/geocode";
import { useMapFocusStore } from "@/store/mapFocusStore";
import { useAnnounce } from "@/components/ui/live-region";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type PlaceSearchStatus = "idle" | "loading" | "done" | "error";

/** Debounced (Nominatim allows ~1 req/s) place lookup; stale responses are discarded. */
export function usePlaceSearch(query: string, delay = 500) {
  const [state, setState] = useState<{ q: string; results: PlaceResult[]; status: PlaceSearchStatus }>({
    q: "",
    results: [],
    status: "idle",
  });
  const seq = useRef(0);
  const trimmed = query.trim();

  useEffect(() => {
    const id = ++seq.current;
    if (trimmed.length < 3) return;
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, q: trimmed, status: "loading" }));
      try {
        const results = await searchPlaces(trimmed);
        if (id === seq.current) setState({ q: trimmed, results, status: "done" });
      } catch {
        if (id === seq.current) setState({ q: trimmed, results: [], status: "error" });
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [trimmed, delay]);

  // Below the minimum length the previous results are stale by definition.
  if (trimmed.length < 3) return { results: [] as PlaceResult[], status: "idle" as PlaceSearchStatus };
  // While a newer query is pending, keep showing "loading" rather than results for an older string.
  if (state.q !== trimmed && state.status !== "error") return { results: state.results, status: "loading" as PlaceSearchStatus };
  return { results: state.results, status: state.status };
}

export function PlaceSearch({ className }: { className?: string }) {
  const t = useT("shell");
  const announce = useAnnounce();
  const focus = useMapFocusStore((s) => s.focus);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { results, status } = usePlaceSearch(query);
  const uid = useId();
  const listId = `${uid}-list`;
  const optId = (i: number) => `${uid}-opt-${i}`;
  const showList = open && query.trim().length >= 3;

  useEffect(() => {
    if (status === "done") announce(results.length ? t("search.results", { count: results.length }) : t("search.noResults"));
  }, [status, results.length, announce, t]);

  function select(p: PlaceResult) {
    focus({ lat: p.lat, lon: p.lon, label: p.label });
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
      select(results[active]);
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      } else setQuery("");
    } else if (e.key === "Home" && showList) {
      setActive(0);
    } else if (e.key === "End" && showList) {
      setActive(results.length - 1);
    }
  }

  return (
    <div
      className={cn("relative", className)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <HugeiconsIcon icon={Search01Icon} size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input
        type="search"
        role="combobox"
        aria-label={t("search.label")}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? optId(active) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={t("search.placeholder")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="min-h-10 w-full rounded-control border border-line-strong bg-surface ps-9 pe-9 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
      />
      {status === "loading" && query.trim().length >= 3 ? (
        <Spinner label={t("search.searching")} className="absolute end-3 top-1/2 -translate-y-1/2" />
      ) : null}
      <ul
        id={listId}
        role="listbox"
        aria-label={t("search.resultsLabel")}
        hidden={!showList}
        className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-panel border border-line border-t-2 border-t-brand bg-surface p-1 shadow-pop"
      >
        {status === "done" && results.length === 0 ? <li role="presentation" className="px-3 py-2 text-sm text-ink-2">{t("search.noResults")}</li> : null}
        {status === "error" ? <li role="presentation" className="px-3 py-2 text-sm text-danger">{t("search.error")}</li> : null}
        {status === "loading" && results.length === 0 ? <li role="presentation" className="px-3 py-2 text-sm text-ink-2">{t("search.searching")}</li> : null}
        {status !== "error"
          ? results.map((p, i) => (
              <li
                key={`${p.lat},${p.lon},${i}`}
                id={optId(i)}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(p)}
                className={cn(
                  "cursor-pointer break-words rounded-chip px-3 py-2 text-sm text-ink pointer-coarse:min-h-11",
                  i === active && "bg-sunken ring-2 ring-inset ring-focus",
                )}
              >
                {p.label}
              </li>
            ))
          : null}
      </ul>
    </div>
  );
}
