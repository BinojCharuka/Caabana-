import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import { constantTimeEqual, sha256Hex } from '@/lib/security/crypto';
import {
  getClientIp,
  isSameOriginRequest,
  jsonError,
  parseJsonBody,
} from '@/lib/security/http';
import {
  hashPassword,
  strongPasswordSchema,
  usernameSchema,
} from '@/lib/security/password';

const forgotSchema = z.object({
  username: usernameSchema,
  recoveryCredential: z.string().trim().min(6).max(128),
  newPassword: strongPasswordSchema,
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const ip = getClientIp(req);
  const limit = await checkDistributedRateLimit(`forgot:${ip}`, 8, 900);
  if (!limit.allowed) {
    return jsonError('Too many recovery attempts. Please try again later.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = forgotSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message || 'Invalid password recovery input.',
      400
    );
  }

  const { username, recoveryCredential, newPassword } = parsed.data;

  const adminRes = await query<{
    id: string;
    mfa_enabled: boolean;
    recovery_codes_hashes: string[];
  }>(
    `SELECT id, mfa_enabled, recovery_codes_hashes
     FROM admins WHERE username = $1 AND is_active = TRUE LIMIT 1`,
    [username]
  );

  const admin = adminRes.rows[0];
  if (!admin) {
    await recordAuditEvent({
      action: 'ADMIN_PASSWORD_RESET_FAILED',
      actorType: 'PUBLIC',
      ipAddress: ip,
      metadata: { reason: 'invalid_recovery' },
    });
    return jsonError('Invalid recovery credentials or expired token.', 401);
  }

  const tokenHash = sha256Hex(recoveryCredential);
  const tokenRes = await query<{ id: string }>(
    `SELECT id FROM password_reset_tokens
     WHERE admin_id = $1 AND token_hash = $2 AND used_at IS NULL AND expires_at > NOW()
     LIMIT 1`,
    [admin.id, tokenHash]
  );

  let matchedTokenId = tokenRes.rows[0]?.id ?? null;
  let matchedRecoveryIdx = -1;

  if (!matchedTokenId && admin.mfa_enabled) {
    const codeHash = sha256Hex(recoveryCredential.toUpperCase());
    const hashes = Array.isArray(admin.recovery_codes_hashes)
      ? admin.recovery_codes_hashes
      : [];
    matchedRecoveryIdx = hashes.findIndex((h) => constantTimeEqual(h, codeHash));
  }

  if (!matchedTokenId && matchedRecoveryIdx < 0) {
    await recordAuditEvent({
      action: 'ADMIN_PASSWORD_RESET_FAILED',
      actorType: 'PUBLIC',
      targetType: 'admin',
      targetId: admin.id,
      ipAddress: ip,
    });
    return jsonError('Invalid recovery credentials or expired token.', 401);
  }

  const newHash = await hashPassword(newPassword);

  await withTransaction(async (client) => {
    if (matchedTokenId) {
      await client.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
        [matchedTokenId]
      );
    }
    if (matchedRecoveryIdx >= 0) {
      const remaining = admin.recovery_codes_hashes.filter(
        (_h, idx) => idx !== matchedRecoveryIdx
      );
      await client.query(
        'UPDATE admins SET recovery_codes_hashes = $1::jsonb WHERE id = $2',
        [JSON.stringify(remaining), admin.id]
      );
    }

    await client.query(
      `UPDATE admins
       SET password_hash = $1,
           failed_attempts = 0,
           locked_until = NULL,
           password_changed_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [newHash, admin.id]
    );
    await client.query(
      'UPDATE admin_sessions SET revoked_at = NOW() WHERE admin_id = $1 AND revoked_at IS NULL',
      [admin.id]
    );
    await recordAuditEvent(
      {
        action: 'ADMIN_PASSWORD_RESET',
        actorType: 'ADMIN',
        actorId: admin.id,
        targetType: 'admin',
        targetId: admin.id,
        ipAddress: ip,
        metadata: { method: matchedTokenId ? 'cli_token' : 'mfa_recovery_code' },
      },
      client
    );
  });

  return NextResponse.json({
    ok: true,
    message: 'Password updated. All previous sessions have been invalidated.',
  });
}
