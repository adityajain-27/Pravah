"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Location01Icon, Moon01Icon, Notification01Icon, LanguageSquareIcon, Search01Icon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { THEME_STORAGE_KEY } from "@/components/ui/theme-toggle";
import { usePlaceSearch } from "./PlaceSearch";
import { navForRole } from "@/lib/roles";
import { LOCALES, useLocale, useT } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";
import { useMapFocusStore } from "@/store/mapFocusStore";
import { useRealtimeStore } from "@/store/realtimeStore";
import { cn } from "@/lib/utils";

type Entry = { id: string; group: "navigate" | "actions" | "places"; label: string; icon: IconSvgElement; run: () => void };

function toggleTheme() {
  const next = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", next);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
  } catch {
    /* storage unavailable: theme still applies for this session */
  }
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT("shell");
  const tc = useT("common");
  const router = useRouter();
  const { locale, setLocale } = useLocale();
  const role = useAuthStore((s) => s.user?.role ?? null);
  const focusPlace = useMapFocusStore((s) => s.focus);
  const setFeedOpen = useRealtimeStore((s) => s.setFeedOpen);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const uid = useId();
  const { results: places, status: placeStatus } = usePlaceSearch(open ? query : "");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const close = () => onOpenChange(false);
    const list: Entry[] = [];
    for (const n of navForRole(role)) {
      const label = tc(n.labelKey);
      if (match(label)) list.push({ id: `nav-${n.href}`, group: "navigate", label, icon: n.icon, run: () => { close(); router.push(n.href); } });
    }
    const actions: Entry[] = [
      { id: "act-theme", group: "actions", label: t("palette.toggleTheme"), icon: Moon01Icon, run: () => { close(); toggleTheme(); } },
      { id: "act-alerts", group: "actions", label: t("palette.openAlerts"), icon: Notification01Icon, run: () => { close(); setFeedOpen(true); } },
      ...LOCALES.filter((l) => l !== locale).map<Entry>((l) => ({
        id: `act-lang-${l}`,
        group: "actions",
        label: t("palette.switchLanguage", { language: tc(`languages.${l}`) }),
        icon: LanguageSquareIcon,
        run: () => { close(); setLocale(l); },
      })),
    ];
    list.push(...actions.filter((a) => match(a.label)));
    places.forEach((p, i) =>
      list.push({ id: `place-${i}`, group: "places", label: p.label, icon: Location01Icon, run: () => { close(); focusPlace({ lat: p.lat, lon: p.lon, label: p.label }); } }),
    );
    return list;
  }, [query, role, tc, t, locale, setLocale, places, router, onOpenChange, setFeedOpen, focusPlace]);

  const active = Math.min(cursor, Math.max(entries.length - 1, 0));
  const optId = (id: string) => `${uid}-${id}`;
  const listId = `${uid}-list`;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor(entries.length ? (active + 1) % entries.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor(entries.length ? (active - 1 + entries.length) % entries.length : 0);
    } else if (e.key === "Home") {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setCursor(Math.max(entries.length - 1, 0));
    } else if (e.key === "Enter" && entries[active]) {
      e.preventDefault();
      entries[active].run();
    }
  }

  const groupLabel = { navigate: t("palette.groupNavigate"), actions: t("palette.groupActions"), places: t("palette.groupPlaces") };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setQuery("");
          setCursor(0);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent closeLabel={tc("actions.close")} className="max-w-xl">
        <DialogTitle className="sr-only">{t("palette.title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("palette.description")}</DialogDescription>
        <div className="relative">
          <HugeiconsIcon icon={Search01Icon} size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={entries[active] ? optId(entries[active].id) : undefined}
            aria-label={t("palette.placeholder")}
            placeholder={t("palette.placeholder")}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
            className="min-h-11 w-full rounded-control border border-line-strong bg-surface ps-9 pe-3 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-focus"
          />
        </div>
        <ul id={listId} role="listbox" aria-label={t("palette.listLabel")} className="-mx-1 max-h-80 overflow-y-auto">
          {entries.map((e, i) => (
            <li key={e.id} role="presentation">
              {i === 0 || entries[i - 1].group !== e.group ? (
                <p aria-hidden="true" className="px-2 pb-1 pt-2 text-xs font-medium text-ink-3">{groupLabel[e.group]}</p>
              ) : null}
              <div
                id={optId(e.id)}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setCursor(i)}
                onClick={e.run}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center gap-2 rounded-chip px-2 py-1.5 text-sm text-ink pointer-coarse:min-h-11",
                  i === active && "bg-sunken ring-2 ring-inset ring-focus",
                )}
              >
                <HugeiconsIcon icon={e.icon} size={16} aria-hidden="true" className="shrink-0 text-ink-2" />
                <span className="min-w-0 break-words">{e.label}</span>
                {e.group === "places" ? <span className="ms-auto shrink-0 text-xs text-ink-3">{t("palette.focusPlace")}</span> : null}
              </div>
            </li>
          ))}
          {entries.length === 0 ? (
            <li role="presentation" className="px-2 py-3 text-sm text-ink-2">
              {placeStatus === "loading" ? t("search.searching") : t("palette.noResults")}
            </li>
          ) : null}
        </ul>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          <Kbd>Esc</Kbd>
          <span className="min-w-0 break-words">{t("palette.hint")}</span>
        </p>
      </DialogContent>
    </Dialog>
  );
}
