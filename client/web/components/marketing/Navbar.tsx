"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconArrowRight } from "./icons";

const NAV_LINKS = [
  { href: "/#whats-inside", label: "What's inside" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/live-map", label: "Live map" },
  { href: "/#impact", label: "Impact" },
  { href: "/#mobile", label: "Mobile" },
];

function Logo({ light }: { light: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden>
        <path d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3" stroke="#14B899" strokeWidth="2.6" strokeLinecap="round" />
        <path
          d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5"
          stroke={light ? "#ffffff" : "#0B1F1B"}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
      <span className={`text-[19px] font-bold tracking-tight ${light ? "text-white" : "text-neutral-900"}`}>PRAVAH</span>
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

  const isDark = open || variant === "dark" || (variant === "auto" && !scrolled);
  const isFloating = variant === "auto";
  const showBar = variant === "auto";

  return (
    <header
      className={`${isFloating ? "fixed inset-x-0 top-0 z-50" : "sticky top-0 z-50"} transition-colors duration-300 ${
        !isDark ? "border-b border-neutral-200 bg-white/90 backdrop-blur-md" : ""
      } ${open ? "bg-neutral-950" : ""}`}
    >
      <nav className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-4 lg:px-12 lg:py-5">
        <Logo light={isDark} />

        <div
          className={`hidden items-center gap-8 text-[14.5px] font-medium md:flex ${
            isDark ? "text-white/85" : "text-neutral-600"
          }`}
        >
          {NAV_LINKS.map((link) => {
            const isActive = active === "live-map" && link.href === "/live-map";
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative pb-1 transition-colors ${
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

        <div className="flex items-center gap-3 sm:gap-4">
          <span
            aria-hidden
            className={`font-devanagari hidden select-none bg-gradient-to-b bg-clip-text text-[22px] font-bold leading-none text-transparent lg:inline-block ${
              isDark ? "from-white to-teal-300" : "from-neutral-800 to-teal-600"
            }`}
          >
            प्रवाह
          </span>
          <Link
            href="/login"
            className={`hidden rounded-full border px-5 py-2 text-[14px] font-medium transition-colors sm:inline-block ${
              isDark ? "border-white/40 text-white hover:bg-white/10" : "border-neutral-300 text-neutral-800 hover:bg-neutral-50"
            }`}
          >
            Sign in
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-full bg-teal-600 px-4 py-2 text-[13.5px] font-semibold text-white shadow-sm shadow-teal-900/10 transition-colors hover:bg-teal-500 sm:px-5 sm:text-[14px]"
          >
            Get started
            <IconArrowRight className="h-3.5 w-3.5" />
          </Link>

          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full border md:hidden ${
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
      </nav>

      {/* mobile menu */}
      <div
        id="mobile-menu"
        className={`md:hidden ${open ? "block" : "hidden"} h-[calc(100dvh-72px)] overflow-y-auto bg-neutral-950 px-6 pb-10`}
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

      {showBar && (
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r from-teal-400 to-teal-200"
          style={{ transform: `scaleX(${progress})`, opacity: scrolled ? 1 : 0, transition: "opacity .3s" }}
        />
      )}
    </header>
  );
}