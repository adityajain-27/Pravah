"use client";

import { create } from "zustand";

export type MapFocusTarget = { lat: number; lon: number; label: string };

type MapFocusState = {
  target: MapFocusTarget | null;
  /** Called by place search / command palette. Map slices consume `target` and then call `clear()`. */
  focus: (t: MapFocusTarget) => void;
  clear: () => void;
};

export const useMapFocusStore = create<MapFocusState>((set) => ({
  target: null,
  focus: (t) => set({ target: t }),
  clear: () => set({ target: null }),
}));
