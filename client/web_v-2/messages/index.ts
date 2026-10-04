// Per-locale namespace loaders (static import paths so the bundler, incl. Cloudflare, can see them).
// To add a namespace: add one line per locale below and create messages/<locale>/<ns>.json.
import type { Locale } from "@/lib/i18n/config";

export type MessageTree = { [key: string]: string | MessageTree };

export const MESSAGE_LOADERS: Record<Locale, Record<string, () => Promise<{ default: MessageTree }>>> = {
  en: {
    common: () => import("./en/common.json"),
    shell: () => import("./en/shell.json"),
    map: () => import("./en/map.json"),
    marketing: () => import("./en/marketing.json"),
    livemap: () => import("./en/livemap.json"),
    auth: () => import("./en/auth.json"),
    command: () => import("./en/command.json"),
    situational: () => import("./en/situational.json"),
    reports: () => import("./en/reports.json"),
    logistics: () => import("./en/logistics.json"),
    admin: () => import("./en/admin.json"),
    driver: () => import("./en/driver.json"),
  },
  hi: {
    common: () => import("./hi/common.json"),
    shell: () => import("./hi/shell.json"),
    map: () => import("./hi/map.json"),
    marketing: () => import("./hi/marketing.json"),
    livemap: () => import("./hi/livemap.json"),
    auth: () => import("./hi/auth.json"),
    command: () => import("./hi/command.json"),
    situational: () => import("./hi/situational.json"),
    reports: () => import("./hi/reports.json"),
    logistics: () => import("./hi/logistics.json"),
    admin: () => import("./hi/admin.json"),
    driver: () => import("./hi/driver.json"),
  },
  as: {
    common: () => import("./as/common.json"),
    shell: () => import("./as/shell.json"),
    map: () => import("./as/map.json"),
    marketing: () => import("./as/marketing.json"),
    livemap: () => import("./as/livemap.json"),
    auth: () => import("./as/auth.json"),
    command: () => import("./as/command.json"),
    situational: () => import("./as/situational.json"),
    reports: () => import("./as/reports.json"),
    logistics: () => import("./as/logistics.json"),
    admin: () => import("./as/admin.json"),
    driver: () => import("./as/driver.json"),
  },
};
