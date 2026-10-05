"use client"

import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { Moon01Icon, Sun01Icon } from "@hugeicons/core-free-icons"

import { Button, type ButtonProps } from "@/components/ui/button"

const STORAGE_KEY = "pravah-theme"
type Theme = "light" | "dark"

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => obs.disconnect()
}
const getSnapshot = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light")
const getServerSnapshot = (): Theme => "light"

type ThemeToggleProps = {
  /** Accessible name, e.g. "Switch to dark theme". Receives the current theme. */
  label: (current: Theme) => string
  className?: string
  size?: "sm" | "md" | "lg"
  variant?: Exclude<ButtonProps["variant"], undefined>
}

function ThemeToggle({ label, className, size = "md", variant = "ghost" }: ThemeToggleProps) {
  const theme = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark"
    document.documentElement.classList.toggle("dark", next === "dark")
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* storage unavailable: theme still applies for this session */
    }
  }

  return (
    <Button iconOnly variant={variant} size={size} className={className} aria-label={label(theme)} onClick={toggle} suppressHydrationWarning>
      <HugeiconsIcon icon={theme === "dark" ? Sun01Icon : Moon01Icon} size={18} strokeWidth={2} aria-hidden="true" />
    </Button>
  )
}

export { ThemeToggle, STORAGE_KEY as THEME_STORAGE_KEY }
export type { ThemeToggleProps }
