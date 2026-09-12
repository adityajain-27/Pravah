"use client";

import { useEffect, useRef, useState } from "react";
import { searchPlaces, type PlaceResult } from "@/lib/api/geocode";
import { IconMapPin } from "@/components/marketing/icons";

export function PlaceSearchInput({
  label,
  value,
  onSelect,
}: {
  label: string;
  value: PlaceResult | null;
  onSelect: (place: PlaceResult) => void;
}) {
  const [query, setQuery] = useState(value?.label ?? "");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 3 || query === value?.label) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await searchPlaces(query));
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="relative">
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</span>
      <div className="relative">
        <IconMapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="Type a place name…"
          className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-9 pr-3 text-[13px] text-neutral-800 outline-none focus:border-teal-400"
        />
      </div>

      {open && (loading || results.length > 0) && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1 shadow-lg">
          {loading && <li className="px-3 py-2 text-[12px] text-neutral-400">Searching…</li>}
          {!loading &&
            results.map((r, i) => (
              <li key={i}>
                <button
                  onClick={() => {
                    onSelect(r);
                    setQuery(r.label);
                    setOpen(false);
                  }}
                  className="block w-full truncate px-3 py-2 text-left text-[12.5px] text-neutral-700 hover:bg-teal-50"
                  title={r.label}
                >
                  {r.label}
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}