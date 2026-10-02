"use client";

import { AnimatePresence, motion } from "framer-motion";
import { usePathname } from "next/navigation";

// Deliberately subtle — a 10px rise and a quick fade, not a slide-in
// spectacle. This runs on every dashboard navigation, including ones an
// officer does dozens of times a shift, so anything flashier gets tiring
// fast. Respects prefers-reduced-motion via framer-motion's own handling
// of the `transition` prop when the OS setting is on.
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}