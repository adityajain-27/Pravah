import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/AppProviders";
import { AuthGate } from "@/components/providers/AuthGate";
import { RealtimeProvider } from "@/components/providers/RealtimeProvider";
import { AppShell } from "@/components/shell/AppShell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <AuthGate>
        <RealtimeProvider>
          <AppShell>{children}</AppShell>
        </RealtimeProvider>
      </AuthGate>
    </AppProviders>
  );
}
