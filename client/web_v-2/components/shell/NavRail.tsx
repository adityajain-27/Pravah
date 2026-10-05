"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { homePathForRole, navForRole, type NavItem } from "@/lib/roles";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function useNav() {
  const role = useAuthStore((s) => s.user?.role ?? null);
  const pathname = usePathname();
  const items = navForRole(role);
  const isActive = (i: NavItem) => pathname === i.href || pathname.startsWith(`${i.href}/`);
  return { role, items, isActive };
}

/** Desktop (>=1024px) slim left rail. The active item gets a woven vertical rail, not just a tint. */
export function NavRail() {
  const t = useT("shell");
  const tc = useT("common");
  const { role, items, isActive } = useNav();
  return (
    <aside className="hidden w-[92px] shrink-0 flex-col border-e border-line bg-surface lg:flex">
      <Link
        href={homePathForRole(role)}
        className="flex h-14 shrink-0 items-center justify-center border-b border-line font-display text-sm font-bold tracking-wide text-ink outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        {t("app.name")}
      </Link>
      <nav aria-label={t("app.mainNav")} className="min-h-0 flex-1 overflow-y-auto py-2">
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-14 flex-col items-center justify-center gap-1 px-1.5 py-2 text-center text-xs leading-tight text-ink-2 outline-none",
                    "hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                    active && "bg-sunken font-semibold text-ink",
                  )}
                >
                  {active ? <span aria-hidden="true" className="weave-rail-v absolute inset-y-0 start-0" /> : null}
                  <HugeiconsIcon icon={item.icon} size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                  <span className="max-w-full break-words [overflow-wrap:anywhere]">{tc(item.labelKey)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

const MAX_TABS = 5;

/** <1024px: bottom tab bar; when there are more than 5 destinations the last tab opens a full menu sheet. */
export function BottomNav() {
  const t = useT("shell");
  const tc = useT("common");
  const { items, isActive } = useNav();
  const [open, setOpen] = useState(false);
  const overflow = items.length > MAX_TABS;
  const tabs = overflow ? items.slice(0, MAX_TABS - 1) : items;
  if (items.length === 0) return null;
  const tabCls = (active: boolean) =>
    cn(
      "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-2xs leading-tight text-ink-2 outline-none",
      "hover:bg-sunken focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      active && "bg-sunken font-semibold text-ink",
    );
  return (
    <nav aria-label={t("app.mobileNav")} className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="flex">
        {tabs.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href} className="flex min-w-0 flex-1">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={cn(tabCls(active), "w-full")}>
                {active ? <span aria-hidden="true" className="weave-rail absolute inset-x-0 top-0" /> : null}
                <HugeiconsIcon icon={item.icon} size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                <span className="max-w-full break-words [overflow-wrap:anywhere]">{tc(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
        {overflow ? (
          <li className="flex min-w-0 flex-1">
            <Sheet open={open} onOpenChange={setOpen}>
              <button type="button" onClick={() => setOpen(true)} className={cn(tabCls(false), "w-full")}>
                <HugeiconsIcon icon={Menu01Icon} size={20} aria-hidden="true" />
                <span>{t("app.menu")}</span>
              </button>
              <SheetContent side="bottom" closeLabel={tc("actions.close")}>
                <SheetHeader>
                  <SheetTitle>{t("app.menuTitle")}</SheetTitle>
                  <SheetDescription className="sr-only">{t("app.mobileNav")}</SheetDescription>
                </SheetHeader>
                <ul className="grid grid-cols-2 gap-2">
                  {items.map((item) => {
                    const active = isActive(item);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-12 items-center gap-2 rounded-control border border-line px-3 py-2 text-sm text-ink outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-focus",
                            active && "border-s-4 border-s-brand bg-sunken font-semibold",
                          )}
                        >
                          <HugeiconsIcon icon={item.icon} size={20} aria-hidden="true" />
                          <span className="min-w-0 break-words">{tc(item.labelKey)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </SheetContent>
            </Sheet>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
