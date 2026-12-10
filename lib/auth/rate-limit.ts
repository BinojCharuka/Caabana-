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
