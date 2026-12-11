import { NextRequest, NextResponse } from 'next/server';
import { checkMemoryRateLimit } from '@/lib/auth/rate-limit';
import { getActiveCabins, getSiteContent } from '@/lib/booking/settings';
import { getClientIp, jsonError } from '@/lib/security/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const maxReq = process.env.NODE_ENV === 'production' ? 180 : 400;
  const limit = checkMemoryRateLimit(`pub:content:${ip}`, maxReq, 60_000);
  if (!limit.allowed) {
    return jsonError('Too many requests. Please slow down.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const [cabins, content] = await Promise.all([
    getActiveCabins(),
    getSiteContent(),
  ]);

  return NextResponse.json(
    {
      cabins: cabins.filter((c) => c.isActive),
      content,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
