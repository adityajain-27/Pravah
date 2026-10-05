"use client";

// Ctrl/Cmd+K quick-jump. Lists only the pages the signed-in role can open
// (navForRole), so it can never offer a link middleware would bounce.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { Kbd } from "@/components/ui/kbd";
import { navForRole } from "@/lib/roles";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";

interface Entry {
  id: string;
  group: "Go to" | "Actions";
  label: string;
  run: () => void;
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role ?? null);
  const logout = useAuthStore((s) => s.logout);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = () => {
    setQuery("");
    setCursor(0);
    onOpenChange(false);
  };

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const list: Entry[] = navForRole(role)
      .filter((n) => match(n.label))
      .map((n) => ({
        id: `nav-${n.href}`,
        group: "Go to" as const,
        label: n.label,
        run: () => {
          close();
          router.push(n.href);
        },
      }));
    if (match("sign out")) {
      list.push({
        id: "act-logout",
        group: "Actions",
        label: "Sign out",
        run: async () => {
          close();
          await logout();
          router.replace("/login");
          router.refresh();
        },
      });
    }
    return list;
    // close is recreated each render but only touches setters + onOpenChange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, role, router, logout, onOpenChange]);

  if (!open) return null;

  const active = Math.min(cursor, Math.max(entries.length - 1, 0));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor(entries.length ? (active + 1) % entries.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor(entries.length ? (active - 1 + entries.length) % entries.length : 0);
    } else if (e.key === "Enter" && entries[active]) {
      e.preventDefault();
      entries[active].run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-start justify-center bg-black/60 px-4 pt-[15vh] backdrop-blur-xs"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#0b1613] shadow-2xl"
      >
        <div className="relative border-b border-white/10">
          <HugeiconsIcon
            icon={Search01Icon}
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
          />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${uid}-list`}
            aria-activedescendant={entries[active] ? `${uid}-${entries[active].id}` : undefined}
            aria-label="Search pages and actions"
            placeholder="Jump to a page…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
            className="h-12 w-full bg-transparent pl-10 pr-4 text-[14px] text-white outline-none placeholder:text-white/30"
          />
        </div>
        <ul id={`${uid}-list`} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {entries.map((e, i) => (
            <li key={e.id} role="presentation">
              {i === 0 || entries[i - 1].group !== e.group ? (
                <p aria-hidden="true" className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-white/30">
                  {e.group}
                </p>
              ) : null}
              <div
                id={`${uid}-${e.id}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setCursor(i)}
                onClick={e.run}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 text-[13px] text-white/75",
                  i === active && "bg-teal-400/10 text-teal-200",
                )}
              >
                {e.label}
              </div>
            </li>
          ))}
          {entries.length === 0 && <li role="presentation" className="px-2.5 py-4 text-[13px] text-white/40">No matches.</li>}
        </ul>
        <p className="flex items-center gap-1.5 border-t border-white/10 px-3 py-2 text-[11px] text-white/35">
          <Kbd>Esc</Kbd> to close · <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move · <Kbd>↵</Kbd> to open
        </p>
      </div>
    </div>
  );
}
