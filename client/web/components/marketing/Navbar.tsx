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
    <Link href="/" className="flex items-center gap-2.5 shrink-0">
      <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden>
        <path
          d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3"
          stroke="#14B899"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5"
          stroke={light ? "#ffffff" : "#0B1F1B"}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`text-[19px] font-bold tracking-tight ${
          light ? "text-white" : "text-neutral-900"
        }`}
      >
        PRAVAH
      </span>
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

  useEffect(() => {
    if (variant !== "auto") return;
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [variant]);

  const isDark = variant === "dark" || (variant === "auto" && !scrolled);
  const isFloating = variant === "auto";

  return (
    <header
      className={`${
        isFloating ? "absolute top-0 left-0 right-0 z-50" : "sticky top-0 z-50"
      } ${!isDark ? "bg-white/90 backdrop-blur-md border-b border-neutral-200" : ""}`}
    >
      <nav className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-5 lg:px-12">
        <Logo light={isDark} />

        <div
          className={`hidden items-center gap-8 text-[14.5px] font-medium md:flex ${
            isDark ? "text-white/85" : "text-neutral-600"
          }`}
        >
          {NAV_LINKS.map((link) => {
            const isActive =
              (active === "live-map" && link.href === "/live-map") || false;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative pb-1 transition-colors hover:${
                  isDark ? "text-white" : "text-neutral-900"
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

        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className={`font-devanagari hidden select-none bg-gradient-to-b bg-clip-text text-[22px] font-bold leading-none text-transparent lg:inline-block ${
              isDark ? "from-white to-teal-300" : "from-neutral-800 to-teal-600"
            }`}
          >
            प्रवाह
          </span>
          <Link
            href="/command-center"
            className={`hidden rounded-full border px-5 py-2 text-[14px] font-medium transition-colors sm:inline-block ${
              isDark
                ? "border-white/40 text-white hover:bg-white/10"
                : "border-neutral-300 text-neutral-800 hover:bg-neutral-50"
            }`}
          >
            Sign in
          </Link>
          <Link
            href="/command-center"
            className="inline-flex items-center gap-1.5 rounded-full bg-teal-600 px-5 py-2 text-[14px] font-semibold text-white shadow-sm shadow-teal-900/10 transition-colors hover:bg-teal-500"
          >
            Get started
            <IconArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </nav>
    </header>
  );
}
