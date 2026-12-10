import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db/pool';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { releaseExpiredHolds } from '@/lib/booking/availability';
import { todayInAppTimezone } from '@/lib/booking/dates';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  await releaseExpiredHolds();
  const today = todayInAppTimezone();
  const monthPrefix = today.slice(0, 7); // YYYY-MM

  const [metricsRes, monthlySeriesRes, upcomingRes, pendingRes, paymentsRes] =
    await Promise.all([
      query<{
        today_bookings: string;
        monthly_bookings: string;
        pending_requests: string;
        confirmed_bookings: string;
        monthly_booking_value_lkr: string;
        verified_collected_lkr: string;
        outstanding_balance_lkr: string;
      }>(
        `SELECT
           (SELECT COUNT(*)::text FROM bookings WHERE check_in = $1::date AND booking_status = 'CONFIRMED') AS today_bookings,
           (SELECT COUNT(*)::text FROM bookings WHERE TO_CHAR(check_in, 'YYYY-MM') = $2 AND booking_status = 'CONFIRMED') AS monthly_bookings,
           (SELECT COUNT(*)::text FROM bookings WHERE booking_status = 'PENDING_PAYMENT') AS pending_requests,
           (SELECT COUNT(*)::text FROM bookings WHERE booking_status = 'CONFIRMED') AS confirmed_bookings,
           (SELECT COALESCE(SUM(total_amount_lkr), 0)::text FROM bookings WHERE TO_CHAR(check_in, 'YYYY-MM') = $2 AND booking_status = 'CONFIRMED') AS monthly_booking_value_lkr,
           (SELECT COALESCE(SUM(amount_lkr), 0)::text FROM payments) AS verified_collected_lkr,
           (SELECT COALESCE(SUM(GREATEST(total_amount_lkr - verified_paid_lkr, 0)), 0)::text FROM bookings WHERE booking_status IN ('CONFIRMED', 'PENDING_PAYMENT')) AS outstanding_balance_lkr`,
        [today, monthPrefix]
      ),
      query<{ month: string; collected_lkr: string }>(
        `SELECT
           TO_CHAR(payment_date, 'YYYY-MM') AS month,
           COALESCE(SUM(amount_lkr), 0)::text AS collected_lkr
         FROM payments
         WHERE payment_date >= (DATE_TRUNC('month', $1::date) - INTERVAL '5 months')::date
         GROUP BY 1
         ORDER BY 1 ASC`,
        [today]
      ),
      query(
        `SELECT b.id, b.booking_reference, c.name AS cabin_name, b.stay_type,
                b.check_in::text, b.check_out::text, b.customer_name,
                b.total_amount_lkr, b.verified_paid_lkr, b.booking_status, b.payment_status
         FROM bookings b
         JOIN cabins c ON c.id = b.cabin_id
         WHERE b.booking_status = 'CONFIRMED' AND b.effective_end_date >= $1::date
         ORDER BY b.check_in ASC
         LIMIT 8`,
        [today]
      ),
      query(
        `SELECT b.id, b.booking_reference, c.name AS cabin_name, b.stay_type,
                b.check_in::text, b.check_out::text, b.customer_name, b.customer_phone,
                b.total_amount_lkr, b.required_deposit_lkr, b.verified_paid_lkr,
                b.hold_expires_at, b.created_at
         FROM bookings b
         JOIN cabins c ON c.id = b.cabin_id
         WHERE b.booking_status = 'PENDING_PAYMENT'
         ORDER BY b.created_at DESC
         LIMIT 8`
      ),
      query(
        `SELECT p.id, p.amount_lkr, p.payment_date::text, p.method, p.reference_note, p.created_at,
                b.id AS booking_id, b.booking_reference, b.customer_name
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         ORDER BY p.created_at DESC
         LIMIT 8`
      ),
    ]);

  const m = metricsRes.rows[0];
  return NextResponse.json({
    today,
    metrics: {
      todayBookings: Number(m.today_bookings),
      monthlyBookings: Number(m.monthly_bookings),
      pendingRequests: Number(m.pending_requests),
      confirmedBookings: Number(m.confirmed_bookings),
      monthlyBookingValueLkr: Number(m.monthly_booking_value_lkr),
      verifiedCollectedLkr: Number(m.verified_collected_lkr),
      outstandingBalanceLkr: Number(m.outstanding_balance_lkr),
    },
    revenueSeries: monthlySeriesRes.rows.map((r) => ({
      month: r.month,
      collectedLkr: Number(r.collected_lkr),
    })),
    upcomingBookings: upcomingRes.rows,
    pendingRequests: pendingRes.rows,
    recentPayments: paymentsRes.rows,
  });
}
