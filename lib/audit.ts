import type { PoolClient } from 'pg';
import { query } from '@/lib/db/pool';

if (typeof window !== 'undefined') {
  throw new Error('lib/audit must never be imported in client-side code.');
}

const SENSITIVE_KEY_RE =
  /pass(word)?|secret|token|cookie|authorization|session|hash|mfa_secret|recovery_code/i;

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => scrubValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubValue(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return value.slice(0, 500);
  }
  return value;
}

export interface AuditEntry {
  action: string;
  actorType: 'ADMIN' | 'PUBLIC' | 'SYSTEM';
  actorId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditEvent(
  entry: AuditEntry,
  client?: PoolClient
): Promise<void> {
  const safeMeta = scrubValue(entry.metadata ?? {}) as Record<string, unknown>;
  const sql = `
    INSERT INTO audit_logs (action, actor_type, actor_id, target_type, target_id, ip_address, metadata)
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
  `;
  const params = [
    entry.action,
    entry.actorType,
    entry.actorId ?? null,
    entry.targetType ?? null,
    entry.targetId ?? null,
    entry.ipAddress ?? null,
    JSON.stringify(safeMeta),
  ];

  if (client) {
    await client.query(sql, params);
  } else {
    await query(sql, params);
  }
}
