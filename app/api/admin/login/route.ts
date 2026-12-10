import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import {
  checkLoginIpRateLimit,
  computeProgressiveLockMinutes,
  recordLoginAttempt,
} from '@/lib/auth/rate-limit';
import {
  createAdminSession,
  isSecureRequest,
  setSessionCookie,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { sha256Hex } from '@/lib/security/crypto';
import {
  getClientIp,
  getUserAgent,
  isSameOriginRequest,
  jsonError,
  parseJsonBody,
} from '@/lib/security/http';
import {
  hashPassword,
  loginPasswordSchema,
  usernameSchema,
  verifyPassword,
} from '@/lib/security/password';

const loginBodySchema = z.object({
  username: usernameSchema,
  password: loginPasswordSchema,
});

// Precomputed dummy Argon2id hash lazily cached so unknown-username requests take similar time.
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('Caabana-Dummy-Timing-Guard-Value!');
  }
  return dummyHashPromise;
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const ip = getClientIp(req);
  const ipLimit = await checkLoginIpRateLimit(ip);
  if (!ipLimit.allowed) {
    return jsonError(
      'Too many login attempts. Please wait before trying again.',
      429,
      { 'Retry-After': String(ipLimit.retryAfterSeconds) }
    );
  }

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = loginBodySchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError('Invalid credentials.', 401);
  }

  const { username, password } = parsed.data;

  const adminRes = await query<{
    id: string;
    username: string;
    password_hash: string;
    role: string;
    is_active: boolean;
    mfa_enabled: boolean;
    failed_attempts: number;
    locked_until: Date | null;
  }>(
    `SELECT id, username, password_hash, role, is_active, mfa_enabled, failed_attempts, locked_until
     FROM admins
     WHERE username = $1
     LIMIT 1`,
    [username]
  );

  const admin = adminRes.rows[0];
  if (!admin) {
    await verifyPassword(await getDummyHash(), password);
    await recordLoginAttempt(username, ip, false);
    await recordAuditEvent({
      action: 'ADMIN_LOGIN_FAILED',
      actorType: 'PUBLIC',
      ipAddress: ip,
      metadata: { reason: 'invalid_credentials', username },
    });
    return jsonError('Invalid credentials.', 401);
  }

  if (admin.locked_until && admin.locked_until.getTime() > Date.now()) {
    const retryAfter = Math.max(
      1,
      Math.ceil((admin.locked_until.getTime() - Date.now()) / 1000)
    );
    await recordLoginAttempt(username, ip, false);
    await recordAuditEvent({
      action: 'ADMIN_LOGIN_BLOCKED_LOCKOUT',
      actorType: 'PUBLIC',
      targetType: 'admin',
      targetId: admin.id,
      ipAddress: ip,
      metadata: { retryAfterSeconds: retryAfter },
    });
    return jsonError(
      'Account temporarily locked due to repeated failed attempts. Please try again later.',
      429,
      { 'Retry-After': String(retryAfter) }
    );
  }

  const passwordValid = await verifyPassword(admin.password_hash, password);
  if (!passwordValid || !admin.is_active || admin.role !== 'ADMIN') {
    const nextFailed = admin.failed_attempts + 1;
    const lockMinutes = computeProgressiveLockMinutes(nextFailed);
    await query(
      `UPDATE admins
       SET failed_attempts = $1,
           locked_until = CASE WHEN $2 > 0 THEN NOW() + ($2 || ' minutes')::interval ELSE NULL END,
           updated_at = NOW()
       WHERE id = $3`,
      [nextFailed, String(lockMinutes), admin.id]
    );
    await recordLoginAttempt(username, ip, false);
    await recordAuditEvent({
      action: 'ADMIN_LOGIN_FAILED',
      actorType: 'PUBLIC',
      targetType: 'admin',
      targetId: admin.id,
      ipAddress: ip,
      metadata: { failedAttempts: nextFailed, lockMinutes },
    });
    return jsonError('Invalid credentials.', 401);
  }

  await query(
    `UPDATE admins
     SET failed_attempts = 0,
         locked_until = NULL,
         last_login_at = CASE WHEN $1 THEN last_login_at ELSE NOW() END,
         updated_at = NOW()
     WHERE id = $2`,
    [admin.mfa_enabled, admin.id]
  );

  const existingToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await createAdminSession({
    adminId: admin.id,
    ipAddress: ip,
    userAgent: getUserAgent(req),
    mfaPending: admin.mfa_enabled,
    revokeTokenHash: existingToken ? sha256Hex(existingToken) : undefined,
  });

  await recordLoginAttempt(username, ip, true);
  await recordAuditEvent({
    action: admin.mfa_enabled ? 'ADMIN_PASSWORD_VERIFIED_MFA_PENDING' : 'ADMIN_LOGIN_SUCCESS',
    actorType: 'ADMIN',
    actorId: admin.id,
    targetType: 'admin',
    targetId: admin.id,
    ipAddress: ip,
    metadata: { mfaRequired: admin.mfa_enabled },
  });

  const res = NextResponse.json({
    authenticated: !admin.mfa_enabled,
    mfaRequired: admin.mfa_enabled,
    csrfToken: session.csrfSecret,
  });
  setSessionCookie(res, session.rawToken, session.maxAgeSeconds, isSecureRequest(req));
  return res;
}
