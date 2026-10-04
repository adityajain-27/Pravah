import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/AppProviders";
import { PublicChrome } from "@/components/marketing/PublicChrome";

/** Public route group: no AuthGate, no AppShell. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <PublicChrome>{children}</PublicChrome>
    </AppProviders>
  );
}
