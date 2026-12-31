import { timingSafeEqual } from "node:crypto";

/**
 * In-memory token bucket, keyed by client IP.
 *
 * This API is public and every request fans out to a third-party site, so an
 * unthrottled client can get the server's IP banned upstream. Deliberately
 * dependency-free and per-instance; swap the store for Redis if this ever runs
 * behind more than one replica.
 */

type Bucket = {
  tokens: number;
  updatedAt: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 120);
const MAX_TRACKED_CLIENTS = 10_000;

const buckets = new Map<string, Bucket>();

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the bucket has room again. */
  retryAfter: number;
  resetAt: number;
};

/**
 * Live playback polls a playlist and pulls a segment every few seconds, so a
 * single viewer of the stream proxies would exhaust the general budget.
 */
export const STREAM_MAX_REQUESTS = Number(process.env.STREAM_RATE_LIMIT_PER_MINUTE ?? 900);

export function checkRateLimit(key: string, now = Date.now(), limit = MAX_REQUESTS): RateLimitResult {
  const refillRate = limit / WINDOW_MS;
  let bucket = buckets.get(key);

  if (!bucket) {
    // Cheap LRU-ish eviction: drop the oldest entry once the map gets large.
    if (buckets.size >= MAX_TRACKED_CLIENTS) {
      const oldest = buckets.keys().next();
      if (!oldest.done) buckets.delete(oldest.value);
    }
    bucket = { tokens: limit, updatedAt: now };
  } else {
    const elapsed = now - bucket.updatedAt;
    bucket.tokens = Math.min(limit, bucket.tokens + elapsed * refillRate);
    bucket.updatedAt = now;
    // Refresh insertion order so active clients are not evicted first.
    buckets.delete(key);
  }

  const allowed = bucket.tokens >= 1;
  if (allowed) bucket.tokens -= 1;

  buckets.set(key, bucket);

  const deficit = allowed ? 0 : 1 - bucket.tokens;
  const retryAfter = allowed ? 0 : Math.max(1, Math.ceil(deficit / refillRate / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, Math.floor(bucket.tokens)),
    retryAfter,
    resetAt: now + retryAfter * 1000,
  };
}

/**
 * Our own frontend renders server-side, so every page it builds reaches this
 * API from one IP. Sharing a public per-IP budget meant a cold cache after a
 * deploy burned through it and pages rendered empty. It proves itself with a
 * shared secret instead (`INTERNAL_API_TOKEN`, sent as `x-internal-token`).
 */
export function isInternalRequest(request: Request, token = process.env.INTERNAL_API_TOKEN): boolean {
  const sent = request.headers.get("x-internal-token");
  if (!token || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Derive a client key. The API hostname is not proxied by Cloudflare, so traffic
 * is client -> NPM -> here and only `x-real-ip` is trustworthy: NPM overwrites it
 * with the peer address. A client can put anything in `cf-connecting-ip` and
 * `x-forwarded-for`, which would give it a fresh bucket per request.
 */
export function clientKey(request: Request): string {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * With `INTERNAL_API_TOKEN` set (production) the API serves only our own frontend.
 * Unset, as in local development, everything stays open.
 */
export function isLocked(request: Request): boolean {
  return Boolean(process.env.INTERNAL_API_TOKEN) && !isInternalRequest(request);
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(Math.ceil((result.resetAt - Date.now()) / 1000)),
  };
  if (!result.allowed) headers["Retry-After"] = String(result.retryAfter);
  return headers;
}

/** Test seam. */
export function __resetRateLimit() {
  buckets.clear();
}
