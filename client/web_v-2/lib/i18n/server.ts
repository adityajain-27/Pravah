// Server-side helpers (root layout / server components). No fs: JSON is bundled via static imports.
import { cookies } from "next/headers";
import { MESSAGE_LOADERS, type MessageTree } from "@/messages";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";

export type Messages = Record<string, MessageTree>;

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

/** Loads the given namespaces (default: every registered namespace) for one locale. */
export async function loadMessages(locale: Locale, namespaces?: string[]): Promise<Messages> {
  const loaders = MESSAGE_LOADERS[locale];
  const names = namespaces ?? Object.keys(loaders);
  const out: Messages = {};
  await Promise.all(
    names.map(async (ns) => {
      const load = loaders[ns];
      if (load) out[ns] = (await load()).default;
    }),
  );
  return out;
}
