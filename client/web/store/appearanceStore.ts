"use client";

import { create } from "zustand";

export type Bg = "mist" | "terrain" | "aurora" | "grid" | "dusk" | "paper";
export type Density = "comfortable" | "compact";
export type Width = "focused" | "standard" | "wide" | "full";

export type Appearance = { bg: Bg; density: Density; width: Width };

const KEY = "pravah.appearance.v1";
const DEFAULTS: Appearance = { bg: "mist", density: "comfortable", width: "standard" };

const BGS: Bg[] = ["mist", "terrain", "aurora", "grid", "dusk", "paper"];
const DENSITIES: Density[] = ["comfortable", "compact"];
const WIDTHS: Width[] = ["focused", "standard", "wide", "full"];

function apply(a: Appearance) {
  const el = document.documentElement;
  el.dataset.ixBg = a.bg;
  el.dataset.ixDensity = a.density;
  el.dataset.ixWidth = a.width;
}

type State = Appearance & {
  hydrated: boolean;
  hydrate: () => void;
  set: (patch: Partial<Appearance>) => void;
  reset: () => void;
};

export const useAppearance = create<State>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    let next = DEFAULTS;
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Appearance> | null;
      if (raw) {
        next = {
          bg: BGS.includes(raw.bg as Bg) ? (raw.bg as Bg) : DEFAULTS.bg,
          density: DENSITIES.includes(raw.density as Density) ? (raw.density as Density) : DEFAULTS.density,
          width: WIDTHS.includes(raw.width as Width) ? (raw.width as Width) : DEFAULTS.width,
        };
      }
    } catch {
      /* private mode or corrupt value: fall back to defaults */
    }
    apply(next);
    set({ ...next, hydrated: true });
  },
  set: (patch) => {
    const next = { bg: get().bg, density: get().density, width: get().width, ...patch };
    apply(next);
    set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: the choice still applies for this session */
    }
  },
  reset: () => {
    apply(DEFAULTS);
    set(DEFAULTS);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
}));