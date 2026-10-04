"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Search01Icon, Wifi01Icon, WifiDisconnected01Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { CommandPalette } from "./CommandPalette";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { NotificationBell } from "./NotificationBell";
import { PlaceSearch } from "./PlaceSearch";
import { UserMenu } from "./UserMenu";
import { navForRole } from "@/lib/roles";
import { useAuthStore } from "@/store/authStore";
import { useRealtimeStore, type RealtimeStatus } from "@/store/realtimeStore";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STATUS_ICON = { live: Wifi01Icon, offline: WifiDisconnected01Icon, connecting: Loading03Icon } as const;

function LiveStatus() {
  const t = useT("shell");
  const status: RealtimeStatus = useRealtimeStore((s) => s.status);
  const text = t(`status.${status}`);
  return (
    <span
      title={t("status.label", { status: text })}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-control border px-2 py-1 text-xs font-medium",
        status === "live" ? "border-line-strong text-ink" : "border-dashed border-line-strong text-ink-2",
      )}
    >
      <HugeiconsIcon icon={STATUS_ICON[status]} size={14} aria-hidden="true" className={status === "connecting" ? "animate-spin" : undefined} />
      <span className="sr-only">{t("status.label", { status: text })}</span>
      <span aria-hidden="true" className="hidden xl:inline">{text}</span>
    </span>
  );
}

export function TopBar() {
  const t = useT("shell");
  const tc = useT("common");
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role ?? null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const current = navForRole(role).find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));

  return (
    <header aria-label={t("app.topBar")} className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 lg:px-4">
      <p className="min-w-0 shrink-0 truncate font-display text-base font-semibold text-ink lg:hidden">{t("app.name")}</p>
      <p className="hidden min-w-0 max-w-56 shrink truncate font-display text-base font-semibold text-ink lg:block">{current ? tc(current.labelKey) : null}</p>
      <PlaceSearch className="mx-auto hidden w-full max-w-md md:block" />
      <div className="ms-auto flex items-center gap-1 md:ms-0">
        <Button variant="ghost" iconOnly className="md:hidden" aria-label={t("search.open")} onClick={() => setPaletteOpen(true)}>
          <HugeiconsIcon icon={Search01Icon} size={18} strokeWidth={2} aria-hidden="true" />
        </Button>
        <Button variant="secondary" size="sm" className="hidden gap-2 lg:inline-flex" aria-label={t("palette.open")} onClick={() => setPaletteOpen(true)}>
          <Kbd aria-hidden="true">Ctrl K</Kbd>
        </Button>
        <LiveStatus />
        <NotificationBell />
        <LanguageSwitcher />
        <ThemeToggle label={(cur) => (cur === "dark" ? t("theme.toLight") : t("theme.toDark"))} />
        <UserMenu />
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}
