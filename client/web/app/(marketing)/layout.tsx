import { Bricolage_Grotesque } from "next/font/google";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";

// Display face for the landing page only (set as --font-bricolage on a wrapper,
// consumed by .sp-disp / .sp-title in spatial.css). Scoped to the marketing site
// so Lenis smooth-scroll and this font never touch the dashboard or login.
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={bricolage.variable}>
      <SmoothScrollProvider>{children}</SmoothScrollProvider>
    </div>
  );
}