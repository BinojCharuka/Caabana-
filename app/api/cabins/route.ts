import { NextResponse } from 'next/server';
import { getActiveCabins, getAppSettings } from '@/lib/booking/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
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
