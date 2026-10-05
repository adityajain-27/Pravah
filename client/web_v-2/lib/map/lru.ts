/** Tiny LRU with optional TTL. Map iteration order = recency. */
export class LruCache<V> {
  private store = new Map<string, { value: V; at: number }>();
  constructor(
    private max: number,
    private ttlMs = Infinity,
  ) {}

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > this.ttlMs) {
      this.store.delete(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, value: V) {
    this.store.delete(key);
    this.store.set(key, { value, at: Date.now() });
    while (this.store.size > this.max) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  delete(key: string) {
    this.store.delete(key);
  }
}
