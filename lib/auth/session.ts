import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db/pool';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import { constantTimeEqual, randomToken, sha256Hex } from '@/lib/security/crypto';
import { getClientIp, isSameOriginRequest } from '@/lib/security/http';

if (typeof window !== 'undefined') {
  throw new Error('lib/auth/session must never be imported in client-side code.');
}

export const SESSION_COOKIE_NAME = 'caabana_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const MFA_PENDING_TTL_SECONDS = 60 * 10; // 10 minutes

export interface AdminSessionContext {
  sessionId: string;
  adminId: string;
  username: string;
  role: 'ADMIN';
  mfaEnabled: boolean;
  mfaPending: boolean;
  csrfSecret: string;
  lastLoginAt: string | null;
  expiresAt: string;
}

export function isSecureRequest(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  if (req.nextUrl.protocol === 'https:') return true;
  const host = (req.headers.get('host') || '').split(':')[0];
  if (host === 'localhost' || host === '127.0.0.1') return false;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(
  res: NextResponse,
  rawToken: string,
  maxAgeSeconds = SESSION_TTL_SECONDS,
  secure = process.env.NODE_ENV === 'production'
): void {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(
  res: NextResponse,
  secure = process.env.NODE_ENV === 'production'
): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
}

export async function createAdminSession(params: {
  adminId: string;
  ipAddress: string;
  userAgent: string;
  mfaPending?: boolean;
  revokeTokenHash?: string;
}): Promise<{ rawToken: string; csrfSecret: string; maxAgeSeconds: number }> {
  const rawToken = randomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const csrfSecret = randomToken(24);
  const mfaPending = Boolean(params.mfaPending);
  const maxAgeSeconds = mfaPending
    ? MFA_PENDING_TTL_SECONDS
    : SESSION_TTL_SECONDS;

  await withTransaction(async (client) => {
    if (params.revokeTokenHash) {
      await client.query(
        `UPDATE admin_sessions
         SET revoked_at = NOW()
         WHERE token_hash = $1 AND revoked_at IS NULL`,
        [params.revokeTokenHash]
      );
    }

    await client.query(
      `INSERT INTO admin_sessions (
         admin_id, token_hash, csrf_secret, ip_address, user_agent, mfa_pending, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, NOW() + ($7 || ' seconds')::interval)`,
      [
        params.adminId,
        tokenHash,
        csrfSecret,
        params.ipAddress,
        params.userAgent,
        mfaPending,
        String(maxAgeSeconds),
      ]
    );
  });

  return { rawToken, csrfSecret, maxAgeSeconds };
}

async function lookupSessionByRawToken(
  rawToken: string | undefined
): Promise<(AdminSessionContext & { tokenHash: string }) | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = sha256Hex(rawToken);

  const res = await query<{
    session_id: string;
    admin_id: string;
    username: string;
    role: string;
    mfa_enabled: boolean;
    mfa_pending: boolean;
    csrf_secret: string;
    last_login_at: Date | null;
    expires_at: Date;
    is_active: boolean;
  }>(
    `SELECT
       s.id AS session_id,
       s.admin_id,
       a.username,
       a.role,
       a.mfa_enabled,
       s.mfa_pending,
       s.csrf_secret,
       a.last_login_at,
       s.expires_at,
       a.is_active
     FROM admin_sessions s
     JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row || !row.is_active || row.role !== 'ADMIN') {
    return null;
  }

  return {
    sessionId: row.session_id,
    adminId: row.admin_id,
    username: row.username,
    role: 'ADMIN',
    mfaEnabled: row.mfa_enabled,
    mfaPending: row.mfa_pending,
    csrfSecret: row.csrf_secret,
    lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
    expiresAt: row.expires_at.toISOString(),
    tokenHash,
  };
}

export async function getServerAdminSession(): Promise<AdminSessionContext | null> {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  const found = await lookupSessionByRawToken(rawToken);
  if (!found || found.mfaPending) return null;
  const { tokenHash: _ignored, ...session } = found;
  return session;
}

export async function getPendingMfaSession(
  req: NextRequest
): Promise<(AdminSessionContext & { tokenHash: string }) | null> {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const found = await lookupSessionByRawToken(rawToken);
  if (!found || !found.mfaPending) return null;
  return found;
}

export async function requireAdminApiAuth(
  req: NextRequest,
  options: {
    requireCsrf?: boolean;
    rateLimit?: { limit: number; windowSeconds: number; scope?: string };
  } = {}
): Promise<
  | { ok: true; session: AdminSessionContext & { tokenHash: string } }
  | { ok: false; response: NextResponse }
> {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const found = await lookupSessionByRawToken(rawToken);

  if (!found || found.mfaPending) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Unauthorized.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const requireCsrf =
    options.requireCsrf ?? !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (requireCsrf) {
    if (!isSameOriginRequest(req)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Forbidden origin.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        ),
      };
    }
    const csrfHeader = req.headers.get('x-csrf-token') || '';
    if (!csrfHeader || !constantTimeEqual(csrfHeader, found.csrfSecret)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Invalid or missing CSRF token.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        ),
      };
    }
  }

  const isRead = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const rl = options.rateLimit ?? {
    limit: isRead ? 150 : 60,
    windowSeconds: 60,
    scope: isRead ? 'admin:read' : 'admin:write',
  };
  const ip = getClientIp(req);
  const rate = await checkDistributedRateLimit(
    `${rl.scope || 'admin'}:${found.adminId}:${ip}`,
    rl.limit,
    rl.windowSeconds
  );
  if (!rate.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Too many admin requests. Please slow down.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rate.retryAfterSeconds),
            'Cache-Control': 'no-store',
          },
        }
      ),
    };
  }

  return { ok: true, session: found };
}

export async function revokeSessionByToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = sha256Hex(rawToken);
  await query(
    `UPDATE admin_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash]
  );
}

export async function revokeAllAdminSessions(adminId: string): Promise<void> {
  await query(
    `UPDATE admin_sessions SET revoked_at = NOW() WHERE admin_id = $1 AND revoked_at IS NULL`,
    [adminId]
  );
}
