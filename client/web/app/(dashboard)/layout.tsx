import { AuthGuard } from "@/components/command/AuthGuard";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { PageTransition } from "@/components/providers/PageTransition";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <SmoothScrollProvider>
        <PageTransition>{children}</PageTransition>
      </SmoothScrollProvider>
    </AuthGuard>
  );
}