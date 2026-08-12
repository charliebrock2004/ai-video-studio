import { tooManyRequests } from "@/lib/api/http";

/**
 * Sliding-window rate limiter.
 *
 * The default store is in-process, which is correct for a single Node instance
 * and for local development. `RateLimitStore` is the seam to swap in Redis or
 * Upstash when the app is scaled horizontally — no call site changes.
 */
export interface RateLimitStore {
  hit(key: string, windowMs: number): Promise<number[]>;
}

class MemoryStore implements RateLimitStore {
  private readonly buckets = new Map<string, number[]>();
  private lastSweep = Date.now();

  async hit(key: string, windowMs: number): Promise<number[]> {
    const now = Date.now();
    this.sweep(now);
    const cutoff = now - windowMs;
    const hits = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    hits.push(now);
    this.buckets.set(key, hits);
    return hits;
  }

  /** Drop cold buckets occasionally so memory does not grow unbounded. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, hits] of this.buckets) {
      const newest = hits[hits.length - 1];
      if (newest === undefined || now - newest > 3_600_000) {
        this.buckets.delete(key);
      }
    }
  }
}

const store: RateLimitStore = new MemoryStore();

export interface RateLimitRule {
  /** Stable identifier so different endpoints do not share a bucket. */
  name: string;
  limit: number;
  windowMs: number;
}

export const RATE_LIMITS = {
  signin: { name: "signin", limit: 8, windowMs: 10 * 60_000 },
  signup: { name: "signup", limit: 5, windowMs: 60 * 60_000 },
  passwordReset: { name: "reset", limit: 5, windowMs: 60 * 60_000 },
  generate: { name: "generate", limit: 20, windowMs: 60 * 60_000 },
  upload: { name: "upload", limit: 40, windowMs: 60 * 60_000 },
  mutate: { name: "mutate", limit: 120, windowMs: 60_000 },
} satisfies Record<string, RateLimitRule>;

export async function enforceRateLimit(
  rule: RateLimitRule,
  identifier: string,
): Promise<void> {
  const hits = await store.hit(`${rule.name}:${identifier}`, rule.windowMs);
  if (hits.length > rule.limit) {
    const oldest = hits[0] ?? Date.now();
    const retryAfter = Math.max(
      1,
      Math.ceil((oldest + rule.windowMs - Date.now()) / 1000),
    );
    throw tooManyRequests(
      `Too many requests. Try again in ${retryAfter}s.`,
      retryAfter,
    );
  }
}
