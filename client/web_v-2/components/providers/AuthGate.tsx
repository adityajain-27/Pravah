"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { canAccess, homePathForRole } from "@/lib/roles";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

let intentionalLogout = false;
let everAuthed = false;
/** Call right before authStore.logout() so the gate does not show "session expired" or add ?next=. */
export function markIntentionalLogout() {
  intentionalLogout = true;
}

function GateSkeleton({ label }: { label: string }) {
  // Same outer geometry as AppShell (rail + top bar + content) so nothing shifts when it swaps in.
  return (
    <div className="flex h-dvh bg-paper" role="status" aria-label={label} aria-busy="true">
      <div className="hidden w-[88px] shrink-0 flex-col items-center gap-3 border-e border-line bg-surface py-4 lg:flex">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-16" />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="ms-auto h-8 w-28" />
        </div>
        <div className="flex-1 p-4">
          <Skeleton className="h-full w-full" />
        </div>
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const role = useAuthStore((s) => s.user?.role ?? null);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const router = useRouter();
  const pathname = usePathname();
  const t = useT("shell");

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (status === "authenticated") {
      everAuthed = true;
      intentionalLogout = false;
    }
  }, [status]);

  const expired = status === "unauthenticated" && everAuthed && !intentionalLogout;

  useEffect(() => {
    if (status !== "unauthenticated" || expired) return;
    const next = intentionalLogout ? "" : `?next=${encodeURIComponent(pathname)}`;
    router.replace(`/login${next}`);
  }, [status, expired, pathname, router]);

  if (status === "idle" || status === "loading") return <GateSkeleton label={t("gate.loading")} />;

  if (status === "unauthenticated") {
    if (!expired) return <GateSkeleton label={t("gate.loading")} />;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper p-4">
        <ErrorState
          kind="session_expired"
          title={t("gate.expiredTitle")}
          body={t("gate.expiredBody")}
          action={
            <Button asChild>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`}>{t("gate.signIn")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!canAccess(role, pathname)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper p-4">
        <ErrorState
          kind="forbidden"
          title={t("gate.forbiddenTitle")}
          body={t("gate.forbiddenBody")}
          action={
            <Button asChild variant="secondary">
              <Link href={homePathForRole(role)}>{t("gate.goHome")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}
