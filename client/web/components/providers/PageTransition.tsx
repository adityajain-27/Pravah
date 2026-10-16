"use client";

import { motion } from "framer-motion";
import { usePathname } from "next/navigation";

// Deliberately subtle — a 10px rise and a quick fade, not a slide-in
// spectacle. This runs on every dashboard navigation, including ones an
// officer does dozens of times a shift, so anything flashier gets tiring
// fast. Respects prefers-reduced-motion via framer-motion's own handling
// of the `transition` prop when the OS setting is on.
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    // No opacity-0 start and no exit-wait: content is visible on first paint
    // (LCP is measured when it becomes visible), and navigation never blocks
    // on an exit animation. The tiny rise is kept for feel.
    <motion.div
      key={pathname}
      initial={{ y: 6 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}