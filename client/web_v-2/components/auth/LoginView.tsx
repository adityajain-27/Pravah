"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { useT } from "@/lib/i18n";
import type { AuthUser } from "@/lib/types/auth";
import { destinationFor, safeNext } from "./utils";
import { SignInPanel } from "./SignInPanel";
import { ForgotPanel } from "./ForgotPanel";
import { RegisterPanel } from "./RegisterPanel";
import { useStepFocus } from "./shared";

type View = "signin" | "forgot" | "register";

export function LoginView() {
  const t = useT("auth");
  const ts = useT("shell");
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const status = useAuthStore((s) => s.status);
  const role = useAuthStore((s) => s.user?.role);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const [view, setView] = useState<View>("signin");
  const [notice, setNotice] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const focusRef = useStepFocus(view);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (status === "authenticated" && role) {
      router.replace(destinationFor(role, next));
    }
  }, [status, role, next, router]);

  function done(u: AuthUser) {
    setLeaving(true);
    router.replace(destinationFor(u.role, next));
  }

  const checking = status === "idle" || status === "loading";
  const busy = leaving || status === "authenticated";

  return (
    <div className="relative min-h-dvh bg-paper text-ink lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <OfflineBanner message={ts("status.browserOffline")} className="lg:col-span-full" />
      <div className="absolute end-3 top-3 z-10 flex items-center gap-1">
        <LanguageSwitcher />
        <ThemeToggle label={(cur) => (cur === "dark" ? ts("theme.toLight") : ts("theme.toDark"))} />
      </div>

      <aside className="flex flex-col justify-between gap-8 border-b border-line bg-surface px-6 pb-8 pt-16 lg:min-h-dvh lg:border-b-0 lg:border-e lg:px-12 lg:py-14">
        <div className="flex flex-col gap-6">
          <div className="weave-rail w-24" aria-hidden="true" />
          <p className="font-display text-3xl font-semibold tracking-tight">{t("brand.name")}</p>
          <h1 className="max-w-md font-display text-xl font-medium leading-snug text-ink-2 lg:text-2xl">{t("brand.purpose")}</h1>
          <ul className="hidden max-w-md flex-col gap-3 text-sm text-ink-2 lg:flex">
            <li>{t("brand.point1")}</li>
            <li>{t("brand.point2")}</li>
            <li>{t("brand.point3")}</li>
          </ul>
        </div>
        <div className="weave-rail hidden w-full lg:block" aria-hidden="true" />
      </aside>

      <main id="main" className="flex items-start justify-center px-6 py-8 lg:items-center lg:px-12">
        <div className="flex w-full max-w-md flex-col gap-6">
          {checking || busy ? (
            <div role="status" aria-busy="true" className="flex flex-col gap-4">
              <span className="sr-only">{busy ? t("state.redirecting") : t("state.checking")}</span>
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div ref={focusRef} className="flex flex-col gap-6">
              {view === "signin" ? (
                <>
                  <div>
                    <h2 className="font-display text-2xl font-semibold" tabIndex={-1}>{t("signIn.title")}</h2>
                    <p className="mt-1 text-sm text-ink-2">{t("signIn.subtitle")}</p>
                  </div>
                  {notice ? <p role="status" className="rounded-control border border-brand border-s-4 bg-sunken px-3 py-2 text-sm">{notice}</p> : null}
                  <SignInPanel onSuccess={done} onForgot={() => { setNotice(null); setView("forgot"); }} />
                  <div className="flex flex-col gap-3 border-t border-line pt-5 text-sm">
                    <p className="text-ink-2">{t("signIn.staffNote")}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-ink-2">{t("signIn.noAccount")}</span>
                      <Button type="button" variant="link" onClick={() => { setNotice(null); setView("register"); }}>{t("signIn.createAccount")}</Button>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-control border border-dashed border-line-strong px-3 py-2 text-ink-3">
                      <span className="min-w-0">{t("sso.label")}</span>
                      <span className="shrink-0 text-xs font-medium">{t("sso.unavailable")}</span>
                    </div>
                  </div>
                </>
              ) : null}
              {view === "forgot" ? (
                <ForgotPanel
                  onBack={() => setView("signin")}
                  onDone={() => { setNotice(t("forgot.done")); setView("signin"); }}
                />
              ) : null}
              {view === "register" ? <RegisterPanel onSuccess={done} onBack={() => setView("signin")} /> : null}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
