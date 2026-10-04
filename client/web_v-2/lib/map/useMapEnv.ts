"use client";

import { useSyncExternalStore } from "react";

export type MapTheme = "light" | "dark";

function subscribeTheme(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
}
const themeSnapshot = (): MapTheme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/** Current theme, following html.dark class changes. Layers depend on it to re-resolve colors. */
export function useMapTheme(): MapTheme {
  return useSyncExternalStore(subscribeTheme, themeSnapshot, () => "light");
}

const RM_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeRm(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeRm, () => window.matchMedia(RM_QUERY).matches, () => false);
}
