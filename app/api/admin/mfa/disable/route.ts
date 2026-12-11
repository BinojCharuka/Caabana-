import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { decryptSecret } from '@/lib/security/crypto';
import { getClientIp, jsonError, parseJsonBody } from '@/lib/security/http';
import { loginPasswordSchema, verifyPassword } from '@/lib/security/password';
import { verifyTotpCode } from '@/lib/security/totp';

const disableSchema = z.object({
  currentPassword: loginPasswordSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code'),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, {
    rateLimit: { limit: 8, windowSeconds: 900, scope: 'admin:mfa-disable' },
  });
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 2048);
  if (!body.ok) return body.response;

  const parsed = disableSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid MFA disable input.', 400);
  }

  const adminRes = await query<{
    password_hash: string;
    mfa_enabled: boolean;
    mfa_secret_encrypted: string | null;
  }>(
    'SELECT password_hash, mfa_enabled, mfa_secret_encrypted FROM admins WHERE id = $1 LIMIT 1',
    [auth.session.adminId]
  );
  const admin = adminRes.rows[0];
  if (!admin || !(await verifyPassword(admin.password_hash, parsed.data.currentPassword))) {
    return jsonError('Invalid credentials.', 401);
  }
  if (!admin.mfa_enabled || !admin.mfa_secret_encrypted) {
    return jsonError('MFA is already disabled.', 400);
  }

  const secret = decryptSecret(admin.mfa_secret_encrypted);
  if (!verifyTotpCode(secret, parsed.data.code)) {
    return jsonError('Invalid authenticator code.', 401);
  }

  await query(
    `UPDATE admins
     SET mfa_enabled = FALSE,
         mfa_secret_encrypted = NULL,
         recovery_codes_hashes = '[]'::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [auth.session.adminId]
  );

  await recordAuditEvent({
    action: 'ADMIN_MFA_DISABLED',
    actorType: 'ADMIN',
    actorId: auth.session.adminId,
    targetType: 'admin',
    targetId: auth.session.adminId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
