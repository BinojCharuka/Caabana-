import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  return NextResponse.json({
    authenticated: true,
    csrfToken: auth.session.csrfSecret,
    admin: {
      id: auth.session.adminId,
      username: auth.session.username,
      role: auth.session.role,
      mfaEnabled: auth.session.mfaEnabled,
      lastLoginAt: auth.session.lastLoginAt,
    },
  });
}
