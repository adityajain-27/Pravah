"use client";

import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toast";
import { AlertAnnouncer } from "@/components/ui/live-region";
import { useT } from "@/lib/i18n";

/** Auth-free: safe to wrap public pages too. Needs <I18nProvider> above it (root layout provides it). */
export function AppProviders({ children }: { children: ReactNode }) {
  const t = useT("shell");
  return (
    <TooltipProvider>
      {children}
      <Toaster dismissLabel={t("providers.dismissToast")} regionLabel={t("providers.toastRegion")} />
      <AlertAnnouncer />
    </TooltipProvider>
  );
}
