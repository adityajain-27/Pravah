"use client"

import * as React from "react"
import { create } from "zustand"
import { cn } from "@/lib/utils"

export type Politeness = "polite" | "assertive"

type AnnounceState = {
  polite: string
  assertive: string
  announce: (message: string, politeness?: Politeness) => void
}

const useAnnounceStore = create<AnnounceState>((set) => ({
  polite: "",
  assertive: "",
  announce: (message, politeness = "polite") => {
    // Clear first so repeating an identical message is still announced.
    set({ [politeness]: "" } as Partial<AnnounceState>)
    setTimeout(() => set({ [politeness]: message } as Partial<AnnounceState>), 50)
  },
}))

/** Imperative announce, usable outside React (e.g. socket handlers). */
export function announce(message: string, politeness: Politeness = "polite") {
  useAnnounceStore.getState().announce(message, politeness)
}

/** Returns a stable `announce(message, politeness?)` function. */
export function useAnnounce() {
  return useAnnounceStore((s) => s.announce)
}

type LiveRegionProps = Omit<React.ComponentProps<"div">, "children"> & {
  message: string
  politeness?: Politeness
}

/** Visually hidden aria-live announcer. Message text comes from the caller. */
export function LiveRegion({ message, politeness = "polite", className, ...props }: LiveRegionProps) {
  return (
    <div
      role={politeness === "assertive" ? "alert" : "status"}
      aria-live={politeness}
      aria-atomic="true"
      className={cn("sr-only", className)}
      {...props}
    >
      {message}
    </div>
  )
}

/** Place once at the app root; renders both polite and assertive regions fed by useAnnounce(). */
export function AlertAnnouncer() {
  const polite = useAnnounceStore((s) => s.polite)
  const assertive = useAnnounceStore((s) => s.assertive)
  return (
    <>
      <LiveRegion message={polite} politeness="polite" />
      <LiveRegion message={assertive} politeness="assertive" />
    </>
  )
}
