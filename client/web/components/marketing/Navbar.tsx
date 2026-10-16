"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconArrowRight } from "./icons";

const NAV_LINKS = [
  { href: "/#platform", label: "Platform" },
  { href: "/#app", label: "Inside the app" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/live-map", label: "Live map" },
  { href: "/#impact", label: "Impact" },
  { href: "/#mobile", label: "Mobile" },
];

function Logo({ light }: { light: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2">
      <img src="/images/pravah-logo.png" alt="" width={28} height={28} className="h-[28px] w-auto drop-shadow-[0_2px_8px_rgba(20,184,153,0.35)]" />
      <span className={`text-[16px] font-bold tracking-tight ${light ? "text-white" : "text-neutral-900"}`}>PRAVAH</span>
    </Link>
  );
}

export function Navbar({
  active,
  variant = "auto",
}: {
  active?: "live-map";
  variant?: "auto" | "dark" | "light";
}) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock page scroll while the mobile menu is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // One compact floating glass pill. Dark glass reads on both the dark hero and the light sections;
  // the "light" variant (live map page) swaps to a light glass.
  const isDark = open || variant !== "light";
  const isFloating = variant === "auto";
  const showBar = variant === "auto";

  return (
    <header
      className={`${isFloating ? "fixed inset-x-0 top-0 z-50" : "sticky top-0 z-50"} px-3 pt-2.5 sm:px-5 sm:pt-3 ${open ? "bg-neutral-950/95 backdrop-blur-xl" : "pointer-events-none"}`}
    >
      <nav
        className={`pointer-events-auto relative mx-auto flex max-w-[1040px] items-center justify-between gap-4 overflow-hidden rounded-full border py-1.5 pl-4 pr-1.5 backdrop-blur-2xl transition-all duration-300 sm:pl-5 ${
          isDark
            ? `border-white/12 ${scrolled ? "bg-neutral-950/75 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.6)]" : "bg-neutral-950/25"}`
            : "border-neutral-200/80 bg-white/65 shadow-[0_10px_40px_-14px_rgba(0,0,0,0.25)]"
        }`}
      >
        <Logo light={isDark} />

        <div
          className={`hidden items-center gap-5 text-[13.5px] font-medium lg:gap-6 md:flex ${
            isDark ? "text-white/85" : "text-neutral-600"
          }`}
        >
          {NAV_LINKS.map((link) => {
            const isActive = active === "live-map" && link.href === "/live-map";
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative py-1 transition-colors ${
                  isDark ? "hover:text-white" : "hover:text-neutral-900"
                } ${
                  isActive
                    ? "text-teal-500 after:absolute after:-bottom-[1px] after:left-0 after:h-[2px] after:w-full after:rounded-full after:bg-teal-500"
                    : ""
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <span
            aria-hidden
            className={`font-devanagari hidden select-none bg-gradient-to-b bg-clip-text text-[17px] font-bold leading-none text-transparent xl:inline-block ${
              isDark ? "from-white to-teal-300" : "from-neutral-800 to-teal-600"
            }`}
          >
            प्रवाह
          </span>
          <Link
            href="/login"
            className={`hidden rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors sm:inline-block ${
              isDark ? "border-white/25 text-white hover:bg-white/10" : "border-neutral-300 text-neutral-800 hover:bg-neutral-50"
            }`}
          >
            Sign in
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-full bg-teal-600 px-4 py-1.5 text-[13px] font-semibold text-white shadow-sm shadow-teal-900/10 transition-colors hover:bg-teal-500"
          >
            Get started
            <IconArrowRight className="h-3 w-3" />
          </Link>

          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border md:hidden ${
              isDark ? "border-white/30 text-white" : "border-neutral-300 text-neutral-800"
            }`}
          >
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
            <span
              aria-hidden
              className={`absolute h-0.5 w-4 rounded-full bg-current transition-transform duration-300 ${
                open ? "rotate-45" : "-translate-y-[3px]"
              }`}
            />
            <span
              aria-hidden
              className={`absolute h-0.5 w-4 rounded-full bg-current transition-transform duration-300 ${
                open ? "-rotate-45" : "translate-y-[3px]"
              }`}
            />
          </button>
        </div>
        {showBar && (
          <div
            aria-hidden
            className="absolute inset-x-6 bottom-0 h-[2px] origin-left rounded-full bg-gradient-to-r from-teal-400 to-teal-200"
            style={{ transform: `scaleX(${progress})`, opacity: scrolled ? 1 : 0, transition: "opacity .3s" }}
          />
        )}
      </nav>

      {/* mobile menu */}
      <div
        id="mobile-menu"
        className={`md:hidden ${open ? "block" : "hidden"} pointer-events-auto mt-2 h-[calc(100dvh-64px)] overflow-y-auto px-3 pb-10`}
      >
        <ul className="flex flex-col">
          {NAV_LINKS.map((link) => (
            <li key={link.href} className="border-b border-white/10">
              <Link
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between py-5 text-[22px] font-semibold text-white"
              >
                {link.label}
                <IconArrowRight className="h-5 w-5 text-teal-400" />
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/login"
          onClick={() => setOpen(false)}
          className="mt-8 flex w-full items-center justify-center rounded-full bg-teal-600 py-3.5 text-[15px] font-semibold text-white"
        >
          Sign in to the command center
        </Link>
      </div>

    </header>
  );
}