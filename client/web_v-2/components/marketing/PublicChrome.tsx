"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { useT } from "@/lib/i18n";
import { homePathForRole } from "@/lib/roles";
import { useAuthStore } from "@/store/authStore";

/** Resolve the session once per visit so the header can offer "Open your workspace". Deferred so it never competes with LCP. */
function useOptionalSession() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  useEffect(() => {
    const run = () => void useAuthStore.getState().bootstrap();
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 1200);
    return () => window.clearTimeout(id);
  }, []);
  return { status, user };
}

function Brand() {
  const t = useT("marketing");
  return (
    <Link
      href="/"
      aria-label={t("header.home")}
      className="group inline-flex items-center gap-2 rounded-control font-display text-lg font-semibold tracking-tight text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden="true" focusable="false" className="shrink-0">
        <path d="M0 4h26M0 10h26M0 16h26" stroke="var(--ink)" strokeWidth="2" />
        <path d="M5 0v20M13 0v20M21 0v20" stroke="var(--brand)" strokeWidth="2" />
      </svg>
      <span>PRAVAH</span>
    </Link>
  );
}

function PublicHeader() {
  const t = useT("marketing");
  const tc = useT("shell");
  const pathname = usePathname();
  const { status, user } = useOptionalSession();
  const authed = status === "authenticated" && user;
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 sm:px-5">
      <Brand />
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <nav aria-label={t("header.nav")}>
          <Button asChild variant="ghost" size="md">
            <Link href="/live-map" aria-current={pathname === "/live-map" ? "page" : undefined}>
              {t("header.liveMap")}
            </Link>
          </Button>
        </nav>
        <LanguageSwitcher />
        <ThemeToggle
          label={(theme) => (theme === "dark" ? tc("theme.toLight") : tc("theme.toDark"))}
        />
        {authed ? (
          <Button asChild size="md">
            <Link href={homePathForRole(user.role)}>{t("header.openApp")}</Link>
          </Button>
        ) : (
          <Button asChild size="md">
            <Link href="/login">{t("header.signIn")}</Link>
          </Button>
        )}
      </div>
    </header>
  );
}

function PublicFooter() {
  const t = useT("marketing");
  return (
    <footer className="border-t border-line bg-sunken px-4 py-8 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex max-w-md flex-col gap-2">
          <Brand />
          <p className="text-sm text-ink-2">{t("footer.tagline")}</p>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <li>
            <Link href="/live-map" className="underline decoration-brand decoration-2 underline-offset-4">
              {t("footer.liveMap")}
            </Link>
          </li>
          <li>
            <Link href="/login" className="underline decoration-brand decoration-2 underline-offset-4">
              {t("footer.signIn")}
            </Link>
          </li>
        </ul>
      </div>
      <p className="mx-auto mt-6 max-w-6xl text-xs text-ink-3">{t("footer.note")}</p>
    </footer>
  );
}

/** Slim public frame: header always, footer everywhere except the full-bleed map. */
export function PublicChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const fullBleed = pathname === "/live-map";
  const ts = useT("shell");
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <OfflineBanner message={ts("status.browserOffline")} />
      <PublicHeader />
      <main id="main" className="flex min-w-0 flex-1 flex-col">
        {children}
      </main>
      {fullBleed ? null : <PublicFooter />}
    </div>
  );
}
