import "./interior.css";
import { AuthGuard } from "@/components/command/AuthGuard";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { Toaster } from "@/components/ui/toast";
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
        <Toaster />
      </SmoothScrollProvider>
    </AuthGuard>
  );
}