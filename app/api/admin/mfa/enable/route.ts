import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerEnv } from '@/lib/env';
import { query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import {
  constantTimeEqual,
  decryptSecret,
  encryptSecret,
} from '@/lib/security/crypto';
import { getClientIp, jsonError, parseJsonBody } from '@/lib/security/http';
import { generateRecoveryCodes, verifyTotpCode } from '@/lib/security/totp';

const enableSchema = z.object({
  setupToken: z.string().min(20).max(2048),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code'),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, {
    rateLimit: { limit: 10, windowSeconds: 300, scope: 'admin:mfa-enable' },
  });
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = enableSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid MFA setup request.', 400);
  }

  const lastDot = parsed.data.setupToken.lastIndexOf('.');
  if (lastDot <= 0) {
    return jsonError('Invalid MFA setup token.', 400);
  }
  const encrypted = parsed.data.setupToken.slice(0, lastDot);
  const signature = parsed.data.setupToken.slice(lastDot + 1);
  const expectedSig = crypto
    .createHmac('sha256', getServerEnv().SESSION_SECRET)
    .update(encrypted)
    .digest('hex');

  if (!constantTimeEqual(signature, expectedSig)) {
    return jsonError('Invalid MFA setup signature.', 400);
  }

  let payload: { secret: string; adminId: string; expiresAt: number };
  try {
    payload = JSON.parse(decryptSecret(encrypted));
  } catch {
    return jsonError('Corrupted MFA setup token.', 400);
  }

  if (payload.adminId !== auth.session.adminId || payload.expiresAt < Date.now()) {
    return jsonError('MFA setup token expired. Please generate a new QR code.', 400);
  }

  if (!verifyTotpCode(payload.secret, parsed.data.code)) {
    return jsonError('Authenticator code did not match. Please try again.', 400);
  }

  const recovery = generateRecoveryCodes(8);
  const encryptedSecret = encryptSecret(payload.secret);

  await query(
    `UPDATE admins
     SET mfa_enabled = TRUE,
         mfa_secret_encrypted = $1,
         recovery_codes_hashes = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3`,
    [encryptedSecret, JSON.stringify(recovery.hashes), auth.session.adminId]
  );

  await recordAuditEvent({
    action: 'ADMIN_MFA_ENABLED',
    actorType: 'ADMIN',
    actorId: auth.session.adminId,
    targetType: 'admin',
    targetId: auth.session.adminId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({
    ok: true,
    recoveryCodes: recovery.plaintext,
  });
}
