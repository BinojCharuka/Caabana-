import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { releaseExpiredHolds } from '@/lib/booking/availability';
import { addDaysIso, isValidIsoDate, todayInAppTimezone } from '@/lib/booking/dates';
import { getActiveCabins, getAppSettings } from '@/lib/booking/settings';
import { jsonError } from '@/lib/security/http';

const rangeSchema = z.object({
  start: z.string().optional(),
  end: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  await releaseExpiredHolds();

  const parsed = rangeSchema.safeParse({
    start: req.nextUrl.searchParams.get('start') ?? undefined,
    end: req.nextUrl.searchParams.get('end') ?? undefined,
  });
  if (!parsed.success) {
    return jsonError('Invalid calendar range.', 400);
  }

  const today = todayInAppTimezone();
  const start = parsed.data.start || `${today.slice(0, 7)}-01`;
  const end = parsed.data.end || addDaysIso(start, 42);

  if (!isValidIsoDate(start) || !isValidIsoDate(end) || end < start) {
    return jsonError('Invalid start or end date.', 400);
  }

  const [cabins, settings, confirmedRes, pendingRes] = await Promise.all([
    getActiveCabins(),
    getAppSettings(),
    query(
      `SELECT b.id, b.booking_reference, b.cabin_id, c.name AS cabin_name,
              b.stay_type, b.check_in::text, b.check_out::text, b.effective_end_date::text,
              b.nights, b.customer_name, b.customer_phone, b.guests_count,
              b.total_amount_lkr, b.required_deposit_lkr, b.verified_paid_lkr,
              b.booking_status, b.payment_status
       FROM bookings b
       JOIN cabins c ON c.id = b.cabin_id
       WHERE b.booking_status = 'CONFIRMED'
         AND daterange(b.check_in, b.effective_end_date, '[)') && daterange($1::date, $2::date, '[)')
       ORDER BY b.check_in ASC`,
      [start, end]
    ),
    query(
      `SELECT b.id, b.booking_reference, b.cabin_id, c.name AS cabin_name,
              b.stay_type, b.check_in::text, b.check_out::text, b.effective_end_date::text,
              b.nights, b.customer_name, b.customer_phone, b.guests_count,
              b.total_amount_lkr, b.required_deposit_lkr, b.verified_paid_lkr,
              b.booking_status, b.payment_status, b.hold_expires_at
       FROM bookings b
       JOIN cabins c ON c.id = b.cabin_id
       WHERE b.booking_status = 'PENDING_PAYMENT'
         AND (b.hold_expires_at IS NULL OR b.hold_expires_at > NOW())
         AND daterange(b.check_in, b.effective_end_date, '[)') && daterange($1::date, $2::date, '[)')
       ORDER BY b.check_in ASC`,
      [start, end]
    ),
  ]);

  return NextResponse.json({
    start,
    end,
    cabins,
    settings: {
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
      dayStartTime: settings.dayStartTime,
      dayEndTime: settings.dayEndTime,
      holdExpirationMinutes: settings.holdExpirationMinutes,
    },
    confirmedBookings: confirmedRes.rows,
    pendingHolds: pendingRes.rows,
  });
}
