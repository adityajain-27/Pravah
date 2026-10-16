import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist_Mono, Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["600", "700", "800"],
  preload: false, // only the landing wordmark uses it; keep it off the dashboard critical path
});

export const metadata: Metadata = {
  title: "PRAVAH — Disaster-resilient logistics for the North East",
  description:
    "PRAVAH combines weather, terrain, field intelligence and AI to anticipate disruptions and reroute critical logistics across the North East.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={cn(
        "h-full",
        "antialiased",
        geistMono.variable,
        "font-sans",
        inter.variable,
        notoDevanagari.variable,
        bricolage.variable
      )}
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}