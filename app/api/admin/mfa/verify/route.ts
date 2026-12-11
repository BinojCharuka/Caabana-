import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import {
  createAdminSession,
  getPendingMfaSession,
  isSecureRequest,
  setSessionCookie,
} from '@/lib/auth/session';
import {
  constantTimeEqual,
  decryptSecret,
  sha256Hex,
} from '@/lib/security/crypto';
import {
  getClientIp,
  getUserAgent,
  isSameOriginRequest,
  jsonError,
  parseJsonBody,
} from '@/lib/security/http';
import { verifyTotpCode } from '@/lib/security/totp';

const verifySchema = z.object({
  code: z.string().trim().min(6).max(16),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const pending = await getPendingMfaSession(req);
  if (!pending) {
    return jsonError('No active MFA challenge.', 401);
  }

  const csrf = req.headers.get('x-csrf-token') || '';
  if (!csrf || !constantTimeEqual(csrf, pending.csrfSecret)) {
    return jsonError('Invalid CSRF token.', 403);
  }

  const ip = getClientIp(req);
  const rate = await checkDistributedRateLimit(`mfa:${pending.adminId}:${ip}`, 10, 300);
  if (!rate.allowed) {
    return jsonError('Too many verification attempts.', 429, {
      'Retry-After': String(rate.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(req, 2048);
  if (!body.ok) return body.response;

  const parsed = verifySchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError('Invalid verification code.', 400);
  }

  const code = parsed.data.code.toUpperCase();
  const adminRes = await query<{
    mfa_enabled: boolean;
    mfa_secret_encrypted: string | null;
    recovery_codes_hashes: string[];
  }>(
    `SELECT mfa_enabled, mfa_secret_encrypted, recovery_codes_hashes
     FROM admins WHERE id = $1 LIMIT 1`,
    [pending.adminId]
  );

  const admin = adminRes.rows[0];
  if (!admin || !admin.mfa_enabled || !admin.mfa_secret_encrypted) {
    return jsonError('MFA is not configured.', 400);
  }

  let verified = false;
  let usedRecoveryIndex = -1;

  if (/^\d{6}$/.test(code)) {
    const secret = decryptSecret(admin.mfa_secret_encrypted);
    verified = verifyTotpCode(secret, code);
  } else {
    const candidateHash = sha256Hex(code);
    const hashes = Array.isArray(admin.recovery_codes_hashes)
      ? admin.recovery_codes_hashes
      : [];
    usedRecoveryIndex = hashes.findIndex((h) => constantTimeEqual(h, candidateHash));
    verified = usedRecoveryIndex >= 0;
  }

  if (!verified) {
    await recordAuditEvent({
      action: 'ADMIN_MFA_FAILED',
      actorType: 'ADMIN',
      actorId: pending.adminId,
      targetType: 'admin',
      targetId: pending.adminId,
      ipAddress: ip,
    });
    return jsonError('Invalid verification code.', 401);
  }

  if (usedRecoveryIndex >= 0) {
    const remaining = admin.recovery_codes_hashes.filter(
      (_h, idx) => idx !== usedRecoveryIndex
    );
    await query(
      `UPDATE admins SET recovery_codes_hashes = $1::jsonb, last_login_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(remaining), pending.adminId]
    );
  } else {
    await query(`UPDATE admins SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [
      pending.adminId,
    ]);
  }

  // Rotate session on MFA completion to prevent session fixation.
  const rotated = await createAdminSession({
    adminId: pending.adminId,
    ipAddress: ip,
    userAgent: getUserAgent(req),
    mfaPending: false,
    revokeTokenHash: pending.tokenHash,
  });

  await recordAuditEvent({
    action: 'ADMIN_LOGIN_SUCCESS',
    actorType: 'ADMIN',
    actorId: pending.adminId,
    targetType: 'admin',
    targetId: pending.adminId,
    ipAddress: ip,
    metadata: { usedRecoveryCode: usedRecoveryIndex >= 0 },
  });

  const res = NextResponse.json({
    authenticated: true,
    csrfToken: rotated.csrfSecret,
  });
  setSessionCookie(res, rotated.rawToken, rotated.maxAgeSeconds, isSecureRequest(req));
  return res;
}
