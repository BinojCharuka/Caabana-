import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db/pool';
import { requireAdminApiAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const res = await query(
    `SELECT id, action, actor_type, actor_id, target_type, target_id, ip_address, metadata, created_at
     FROM audit_logs
     ORDER BY created_at DESC
     LIMIT 100`
  );

  return NextResponse.json({ logs: res.rows });
}
