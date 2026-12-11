import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerEnv } from '@/lib/env';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { encryptSecret } from '@/lib/security/crypto';
import {
  buildOtpAuthUri,
  generateBase32Secret,
  generateQrDataUrl,
} from '@/lib/security/totp';

function signChallenge(payload: string): string {
  const { SESSION_SECRET } = getServerEnv();
  return crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, {
    rateLimit: { limit: 10, windowSeconds: 300, scope: 'admin:mfa-setup' },
  });
  if (!auth.ok) return auth.response;

  const secret = generateBase32Secret();
  const otpauthUri = buildOtpAuthUri(auth.session.username, secret);
  const qrDataUrl = await generateQrDataUrl(otpauthUri);

  const expiresAt = Date.now() + 10 * 60_000;
  const encrypted = encryptSecret(
    JSON.stringify({ secret, adminId: auth.session.adminId, expiresAt })
  );
  const setupToken = `${encrypted}.${signChallenge(encrypted)}`;

  return NextResponse.json({
    setupToken,
    manualSecret: secret,
    qrDataUrl,
  });
}
