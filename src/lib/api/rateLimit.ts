import { and, eq, gt, lt } from "drizzle-orm";
import { count } from "drizzle-orm";
import { tooManyRequests } from "@/lib/api/http";
import { isServerless } from "@/lib/config";
import { db } from "@/lib/db";
import { rateLimitHits } from "@/db/schema";

/**
 * Sliding-window rate limiter.
 *
 * Two stores implement the same contract:
 *
 *  - MemoryStore is used for a single long-lived Node process (local `next
 *    dev`/`next start`), where it is exact and free.
 *  - DatabaseStore is used on serverless hosts. Each Netlify Function instance
 *    has its own memory, so an in-process counter would give every concurrent
 *    instance a fresh allowance — effectively no brute-force protection at all.
 *    Persisting hits makes the window shared.
 */
export interface RateLimitStore {
  /** Records a hit and returns how many hits fall inside the window. */
  hit(key: string, windowMs: number): Promise<number>;
}

class MemoryStore implements RateLimitStore {
  private readonly buckets = new Map<string, number[]>();
  private lastSweep = Date.now();

  async hit(key: string, windowMs: number): Promise<number> {
    const now = Date.now();
    this.sweep(now);
    const cutoff = now - windowMs;
    const hits = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    hits.push(now);
    this.buckets.set(key, hits);
    return hits.length;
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

class DatabaseStore implements RateLimitStore {
  async hit(key: string, windowMs: number): Promise<number> {
    const cutoff = new Date(Date.now() - windowMs);

    await db.insert(rateLimitHits).values({ bucket: key });
    const [row] = await db
      .select({ hits: count() })
      .from(rateLimitHits)
      .where(
        and(eq(rateLimitHits.bucket, key), gt(rateLimitHits.createdAt, cutoff)),
      );
    const hits = row?.hits ?? 0;

    // Opportunistic pruning keeps the table small without a scheduled job.
    // Sampled so it is not run on every request.
    if (Math.random() < 0.02) {
      await db
        .delete(rateLimitHits)
        .where(lt(rateLimitHits.createdAt, cutoff))
        .catch(() => {});
    }

    return hits;
  }
}

let store: RateLimitStore | null = null;

function getStore(): RateLimitStore {
  if (!store) store = isServerless() ? new DatabaseStore() : new MemoryStore();
  return store;
}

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
  let count: number;
  try {
    count = await getStore().hit(`${rule.name}:${identifier}`, rule.windowMs);
  } catch (error) {
    // A limiter outage must not take the whole endpoint down; log and allow.
    console.error("[rate-limit] store unavailable", error);
    return;
  }

  if (count > rule.limit) {
    const retryAfter = Math.ceil(rule.windowMs / 1000);
    throw tooManyRequests(
      `Too many requests. Try again in ${Math.ceil(retryAfter / 60)} minutes.`,
      retryAfter,
    );
  }
}
