import { query } from '@/lib/db/pool';

if (typeof window !== 'undefined') {
  throw new Error('lib/auth/rate-limit must never be imported in client-side code.');
}

// Lightweight sliding-window rate limiter for public & auth endpoints.
interface Bucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, Bucket>();

export function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (memoryBuckets.size > 5000) {
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function checkLoginIpRateLimit(
  ipAddress: string,
  windowMinutes = 15,
  maxFailures = 15
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const res = await query<{ count: string; oldest_age_sec: string | null }>(
    `SELECT
       COUNT(*)::text AS count,
       EXTRACT(EPOCH FROM ($2::interval - (NOW() - MIN(created_at))))::text AS oldest_age_sec
     FROM login_attempts
     WHERE ip_address = $1
       AND succeeded = FALSE
       AND created_at > NOW() - $2::interval`,
    [ipAddress, `${windowMinutes} minutes`]
  );

  const count = Number(res.rows[0]?.count ?? '0');
  if (count >= maxFailures) {
    const retry = Math.max(
      30,
      Math.ceil(Number(res.rows[0]?.oldest_age_sec ?? '60'))
    );
    return { allowed: false, retryAfterSeconds: retry };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordLoginAttempt(
  identifier: string,
  ipAddress: string,
  succeeded: boolean
): Promise<void> {
  await query(
    `INSERT INTO login_attempts (identifier, ip_address, succeeded)
     VALUES ($1, $2, $3)`,
    [identifier.slice(0, 64), ipAddress.slice(0, 64), succeeded]
  );
}

export function computeProgressiveLockMinutes(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  if (failedAttempts < 8) return 2;
  if (failedAttempts < 12) return 10;
  return 30;
}

export async function checkDistributedRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}> {
  const safeKey = key.slice(0, 140);
  // Fast in-memory pre-check to absorb local floods immediately
  const mem = checkMemoryRateLimit(`m:${safeKey}`, limit, windowSeconds * 1000);
  if (!mem.allowed) {
    return {
      allowed: false,
      retryAfterSeconds: mem.retryAfterSeconds,
      remaining: 0,
    };
  }

  try {
    const res = await query<{ hit_count: number; ttl_sec: number }>(
      `INSERT INTO api_rate_limits (bucket_key, hit_count, window_expires_at)
       VALUES ($1, 1, NOW() + ($2 || ' seconds')::interval)
       ON CONFLICT (bucket_key) DO UPDATE
         SET hit_count = CASE
               WHEN api_rate_limits.window_expires_at <= NOW() THEN 1
               ELSE api_rate_limits.hit_count + 1
             END,
             window_expires_at = CASE
               WHEN api_rate_limits.window_expires_at <= NOW()
               THEN NOW() + ($2 || ' seconds')::interval
               ELSE api_rate_limits.window_expires_at
             END
       RETURNING
         hit_count,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_expires_at - NOW()))))::int AS ttl_sec`,
      [safeKey, String(windowSeconds)]
    );

    // Opportunistic cleanup of expired buckets (~2% of calls)
    if (Math.random() < 0.02) {
      void query('DELETE FROM api_rate_limits WHERE window_expires_at <= NOW()').catch(
        () => {}
      );
    }

    const row = res.rows[0];
    const count = row?.hit_count ?? 1;
    const ttl = row?.ttl_sec ?? windowSeconds;
    const allowed = count <= limit;
    return {
      allowed,
      retryAfterSeconds: allowed ? 0 : Math.max(1, ttl),
      remaining: Math.max(0, limit - count),
    };
  } catch {
    // Memory check already passed; return allowed if DB rate-limit table is unavailable.
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 1,
    };
  }
}
