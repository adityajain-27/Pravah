"use client";

import { createContext, useCallback, useContext, useMemo, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { INTL_TAG, LOCALE_COOKIE, type Locale } from "./config";

export { LOCALES, DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";

type Tree = { [key: string]: string | Tree };
type Messages = Record<string, Tree>;
type Vars = Record<string, string | number>;

type Ctx = { locale: Locale; messages: Messages; fallback: Messages };
const I18nContext = createContext<Ctx | null>(null);

/**
 * Nested providers merge: a child provider's namespaces are added to the parent's,
 * so a route can supply extra namespaces without touching the root layout.
 * `fallback` (English) is only needed when locale !== "en".
 */
export function I18nProvider({
  locale,
  messages,
  fallback,
  children,
}: {
  locale: Locale;
  messages: Messages;
  fallback?: Messages;
  children: ReactNode;
}) {
  const parent = useContext(I18nContext);
  const value = useMemo<Ctx>(
    () => ({
      locale,
      messages: { ...parent?.messages, ...messages },
      fallback: { ...parent?.fallback, ...fallback },
    }),
    [locale, messages, fallback, parent],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useCtx(): Ctx {
  const c = useContext(I18nContext);
  if (!c) throw new Error("useT/useLocale/useFormat must be used inside <I18nProvider>");
  return c;
}

function lookup(tree: Tree | undefined, key: string): string | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of key.split(".")) {
    if (node === undefined || typeof node === "string") return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function useT(ns: string): (key: string, vars?: Vars) => string {
  const { messages, fallback } = useCtx();
  return useCallback(
    (key, vars) => {
      const hit = lookup(messages[ns], key) ?? lookup(fallback[ns], key);
      if (hit === undefined) {
        if (process.env.NODE_ENV !== "production") console.warn(`[i18n] missing key "${ns}:${key}"`);
        return key;
      }
      return interpolate(hit, vars);
    },
    [messages, fallback, ns],
  );
}

export function useLocale(): { locale: Locale; setLocale: (l: Locale) => void } {
  const { locale } = useCtx();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const setLocale = useCallback(
    (l: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
      // Root layout re-reads the cookie and re-provides messages + <html lang>.
      startTransition(() => router.refresh());
    },
    [router],
  );
  return { locale, setLocale };
}

type DateInput = Date | string | number;
const toDate = (d: DateInput) => (d instanceof Date ? d : new Date(d));

export function useFormat() {
  const { locale } = useCtx();
  return useMemo(() => {
    const tag = INTL_TAG[locale];
    const rtf = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
    return {
      date: (d: DateInput, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) =>
        new Intl.DateTimeFormat(tag, opts).format(toDate(d)),
      time: (d: DateInput, opts: Intl.DateTimeFormatOptions = { timeStyle: "short" }) =>
        new Intl.DateTimeFormat(tag, opts).format(toDate(d)),
      number: (n: number, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, opts).format(n),
      relative: (d: DateInput, now: number = Date.now()) => {
        const sec = Math.round((toDate(d).getTime() - now) / 1000);
        const abs = Math.abs(sec);
        if (abs < 60) return rtf.format(sec, "second");
        if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
        if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
        return rtf.format(Math.round(sec / 86400), "day");
      },
    };
  }, [locale]);
}
