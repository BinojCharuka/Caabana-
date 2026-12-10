import { NextRequest, NextResponse } from 'next/server';
import { recordAuditEvent } from '@/lib/audit';
import {
  clearSessionCookie,
  isSecureRequest,
  requireAdminApiAuth,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { getClientIp } from '@/lib/security/http';

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  await revokeSessionByToken(rawToken);

  await recordAuditEvent({
    action: 'ADMIN_LOGOUT',
    actorType: 'ADMIN',
    actorId: auth.session.adminId,
    targetType: 'admin_session',
    targetId: auth.session.sessionId,
    ipAddress: getClientIp(req),
  });

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, isSecureRequest(req));
  return res;
}
