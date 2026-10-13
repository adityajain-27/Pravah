import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono, Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["600", "700", "800"],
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
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        inter.variable,
        bricolage.variable,
        notoDevanagari.variable
      )}
    >
      <body className="min-h-full flex flex-col overflow-x-hidden w-full max-w-[100vw]">
        {children}
      </body>
    </html>
  );
}