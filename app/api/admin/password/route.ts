import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import {
  createAdminSession,
  isSecureRequest,
  requireAdminApiAuth,
  setSessionCookie,
} from '@/lib/auth/session';
import { getClientIp, getUserAgent, jsonError, parseJsonBody } from '@/lib/security/http';
import {
  hashPassword,
  loginPasswordSchema,
  strongPasswordSchema,
  verifyPassword,
} from '@/lib/security/password';

const changePasswordSchema = z.object({
  currentPassword: loginPasswordSchema,
  newPassword: strongPasswordSchema,
});

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, {
    rateLimit: { limit: 8, windowSeconds: 900, scope: 'admin:password' },
  });
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = changePasswordSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid password input.', 400);
  }

  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    return jsonError('New password must be different from your current password.', 400);
  }

  const adminRes = await query<{ password_hash: string }>(
    'SELECT password_hash FROM admins WHERE id = $1 LIMIT 1',
    [auth.session.adminId]
  );
  const admin = adminRes.rows[0];
  if (!admin || !(await verifyPassword(admin.password_hash, currentPassword))) {
    await recordAuditEvent({
      action: 'ADMIN_PASSWORD_CHANGE_FAILED',
      actorType: 'ADMIN',
      actorId: auth.session.adminId,
      targetType: 'admin',
      targetId: auth.session.adminId,
      ipAddress: getClientIp(req),
    });
    return jsonError('Current password is incorrect.', 401);
  }

  const nextHash = await hashPassword(newPassword);
  const ip = getClientIp(req);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE admins
       SET password_hash = $1, password_changed_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [nextHash, auth.session.adminId]
    );
    // Invalidate all existing sessions upon password change.
    await client.query(
      `UPDATE admin_sessions
       SET revoked_at = NOW()
       WHERE admin_id = $1 AND revoked_at IS NULL`,
      [auth.session.adminId]
    );
    await recordAuditEvent(
      {
        action: 'ADMIN_PASSWORD_CHANGED',
        actorType: 'ADMIN',
        actorId: auth.session.adminId,
        targetType: 'admin',
        targetId: auth.session.adminId,
        ipAddress: ip,
      },
      client
    );
  });

  const rotated = await createAdminSession({
    adminId: auth.session.adminId,
    ipAddress: ip,
    userAgent: getUserAgent(req),
    mfaPending: false,
  });

  const res = NextResponse.json({ ok: true, csrfToken: rotated.csrfSecret });
  setSessionCookie(res, rotated.rawToken, rotated.maxAgeSeconds, isSecureRequest(req));
  return res;
}
