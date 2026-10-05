import type { Metadata, Viewport } from "next";
import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Latin,
  Noto_Serif,
  Noto_Serif_Bengali,
  Noto_Serif_Devanagari,
} from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n";
import { getLocale, loadMessages } from "@/lib/i18n/server";

// Each script gets its own entry; the font-family chain in globals.css falls through by glyph
// coverage. Only latin is preloaded. Non-latin entries are still declared on every page but
// fetched lazily by the browser when a glyph needs them, so en pages do not download them.
const anekLatin = Anek_Latin({ subsets: ["latin"], variable: "--font-anek-latin", axes: ["wdth"] });
const anekLatinExt = Anek_Latin({ subsets: ["latin-ext"], variable: "--font-anek-latin-ext", axes: ["wdth"], preload: false });
const anekDeva = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-anek-deva", axes: ["wdth"], preload: false });
const anekBangla = Anek_Bangla({ subsets: ["bengali"], variable: "--font-anek-bangla", axes: ["wdth"], preload: false });
const notoSerif = Noto_Serif({ subsets: ["latin"], variable: "--font-noto-serif", axes: ["wdth"] });
const notoSerifExt = Noto_Serif({ subsets: ["latin-ext"], variable: "--font-noto-serif-ext", axes: ["wdth"], preload: false });
const notoSerifDeva = Noto_Serif_Devanagari({ subsets: ["devanagari"], variable: "--font-noto-serif-deva", axes: ["wdth"], preload: false });
const notoSerifBangla = Noto_Serif_Bengali({ subsets: ["bengali"], variable: "--font-noto-serif-bangla", axes: ["wdth"], preload: false });

export const metadata: Metadata = {
  title: "PRAVAH — Disruption-aware logistics for the North East",
  description:
    "Live road and bridge disruptions across the North East, with the evidence behind each one and freight rerouted before it is stuck.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1428" },
  ],
};

// Runs before first paint so the saved theme never flashes the wrong palette.
const themeInit = `try{var t=localStorage.getItem("pravah-theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

const fontVars = [
  anekLatin.variable,
  anekLatinExt.variable,
  anekDeva.variable,
  anekBangla.variable,
  notoSerif.variable,
  notoSerifExt.variable,
  notoSerifDeva.variable,
  notoSerifBangla.variable,
].join(" ");

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await loadMessages(locale);
  const fallback = locale === "en" ? undefined : await loadMessages("en");
  return (
    <html lang={locale} className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <I18nProvider locale={locale} messages={messages} fallback={fallback}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
