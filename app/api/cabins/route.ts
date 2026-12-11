import { NextRequest, NextResponse } from 'next/server';
import { checkMemoryRateLimit } from '@/lib/auth/rate-limit';
import { getActiveCabins, getAppSettings } from '@/lib/booking/settings';
import { getClientIp, jsonError } from '@/lib/security/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const maxReq = process.env.NODE_ENV === 'production' ? 180 : 400;
  const limit = checkMemoryRateLimit(`pub:cabins:${ip}`, maxReq, 60_000);
  if (!limit.allowed) {
    return jsonError('Too many requests. Please slow down.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const [cabins, settings] = await Promise.all([
    getActiveCabins(),
    getAppSettings(),
  ]);

  return NextResponse.json({
    cabins: cabins.filter((c) => c.isActive),
    rules: {
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
      dayStartTime: settings.dayStartTime,
      dayEndTime: settings.dayEndTime,
      defaultDepositPercent: settings.defaultDepositPercent,
      holdExpirationMinutes: settings.holdExpirationMinutes,
      bookingRestrictions: settings.bookingRestrictions,
    },
  });
}
