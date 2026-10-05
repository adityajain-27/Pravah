"use client";

import { useEffect, useRef, useState } from "react";
import { errorKind } from "@/lib/api/errorKind";
import { useAuthStore } from "@/store/authStore";
import { DISRUPTION_EDIT_ROLES, FIELD_REPORT_REVIEW_ROLES, TRIP_VIEW_ROLES, type Role } from "@/lib/roles";

// Role lists live in lib/roles.ts; these names are kept for existing imports.
export const MANAGER_ROLES = DISRUPTION_EDIT_ROLES;
export const REPORT_ROLES = FIELD_REPORT_REVIEW_ROLES;
export { TRIP_VIEW_ROLES };

export function useRole(): Role | null {
  return useAuthStore((s) => s.user?.role ?? null);
}

export function useCanManage(): boolean {
  const role = useRole();
  return role != null && MANAGER_ROLES.includes(role);
}

/** Confidence arrives 0..1; defensively accept 0..100. */
export function normalizeConfidence(v: number | string | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
}

export { errorKind };

export function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** Eases a displayed integer toward `target`. Jumps straight there when motion is reduced. */
export function useCountUp(target: number | null, durationMs = 600): number | null {
  const reduced = usePrefersReducedMotion();
  const [anim, setAnim] = useState<number | null>(target);
  const fromRef = useRef<number | null>(target);
  useEffect(() => {
    if (target == null) {
      fromRef.current = null;
      return;
    }
    const from = fromRef.current ?? target;
    if (reduced || from === target) {
      fromRef.current = target;
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const v = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      fromRef.current = v;
      setAnim(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, durationMs]);
  if (target == null) return null;
  return reduced ? target : (anim ?? target);
}

/** Ticks every `ms` so relative times stay fresh. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
