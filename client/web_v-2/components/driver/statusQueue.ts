// Offline queue for trip status changes. Memory is the source of truth while
// the tab lives; localStorage mirrors it so a reload or a dead-signal tab
// close does not lose a "delivered". One entry per (user, trip): a newer
// target replaces an older one because the server only cares about the final
// status and applying intermediate ones in order would just add requests.

import type { TripStatus } from "@/lib/types/api";

export const QUEUE_KEY = "pravah-driver-queue";
export const QUEUE_VERSION = 1;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type QueueEntry = {
  userId: string;
  tripId: number;
  target: TripStatus;
  queuedAt: number;
};

let memory: QueueEntry[] | null = null;

function isEntry(e: unknown): e is QueueEntry {
  if (!e || typeof e !== "object") return false;
  const x = e as Record<string, unknown>;
  return (
    typeof x.userId === "string" &&
    typeof x.tripId === "number" &&
    typeof x.queuedAt === "number" &&
    (x.target === "assigned" || x.target === "in_transit" || x.target === "delayed" || x.target === "delivered")
  );
}

function load(): QueueEntry[] {
  if (memory) return memory;
  memory = [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { v?: number; entries?: unknown[] };
      // Unknown version: ignore rather than guess at the shape.
      if (parsed.v === QUEUE_VERSION && Array.isArray(parsed.entries)) memory = parsed.entries.filter(isEntry);
    }
  } catch {
    /* corrupt or unavailable storage: start empty */
  }
  return memory;
}

function persist() {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify({ v: QUEUE_VERSION, entries: memory ?? [] }));
  } catch {
    /* storage full or blocked: memory copy still works for this session */
  }
  listeners.forEach((l) => l());
}

const listeners = new Set<() => void>();
export function subscribeQueue(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

let snapshot: QueueEntry[] = [];
/** Stable reference until the queue changes (for useSyncExternalStore). */
export function queueSnapshot(): QueueEntry[] {
  const cur = load();
  if (snapshot.length !== cur.length || snapshot.some((e, i) => e !== cur[i])) snapshot = [...cur];
  return snapshot;
}
export const EMPTY_QUEUE: QueueEntry[] = [];

export function enqueue(userId: string, tripId: number, target: TripStatus, now = Date.now()): void {
  const rest = load().filter((e) => !(e.userId === userId && e.tripId === tripId));
  memory = [...rest, { userId, tripId, target, queuedAt: now }];
  persist();
}

export function remove(entry: QueueEntry): void {
  memory = load().filter((e) => !(e.userId === entry.userId && e.tripId === entry.tripId && e.queuedAt === entry.queuedAt));
  persist();
}

export function entriesFor(userId: string): QueueEntry[] {
  return load().filter((e) => e.userId === userId);
}

export function isExpired(e: QueueEntry, now = Date.now()): boolean {
  return now - e.queuedAt > MAX_AGE_MS;
}

/** Backoff for flush attempt n (0-based): 2s, 4s, 8s ... capped at 60s. */
export function backoffMs(attempt: number): number {
  return Math.min(60_000, 2_000 * 2 ** attempt);
}
