export const LOCALES = ["en", "hi", "as"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "pravah_locale";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** BCP-47 tags used for Intl formatting. */
export const INTL_TAG: Record<Locale, string> = { en: "en-IN", hi: "hi-IN", as: "as-IN" };
