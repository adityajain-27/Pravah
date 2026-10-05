import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/AppProviders";

export const metadata: Metadata = { title: "Sign in · PRAVAH" };

// Outside (app): providers only, no AuthGate / AppShell.
export default function LoginLayout({ children }: { children: ReactNode }) {
  return <AppProviders>{children}</AppProviders>;
}
