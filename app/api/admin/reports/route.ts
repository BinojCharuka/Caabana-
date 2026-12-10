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
  const monthPrefix = today.slice(0, 7);
  const yearPrefix = today.slice(0, 4);

  const [summaryRes, dailyRes, monthlyRes, yearlyRes, cabinStatsRes, statusStatsRes] =
    await Promise.all([
      query<{
        daily_verified_lkr: string;
        monthly_verified_lkr: string;
        yearly_verified_lkr: string;
        all_time_verified_lkr: string;
        confirmed_booking_value_lkr: string;
        outstanding_confirmed_lkr: string;
        outstanding_pending_lkr: string;
      }>(
        `SELECT
           (SELECT COALESCE(SUM(amount_lkr), 0)::text FROM payments WHERE payment_date = $1::date) AS daily_verified_lkr,
           (SELECT COALESCE(SUM(amount_lkr), 0)::text FROM payments WHERE TO_CHAR(payment_date, 'YYYY-MM') = $2) AS monthly_verified_lkr,
           (SELECT COALESCE(SUM(amount_lkr), 0)::text FROM payments WHERE TO_CHAR(payment_date, 'YYYY') = $3) AS yearly_verified_lkr,
           (SELECT COALESCE(SUM(amount_lkr), 0)::text FROM payments) AS all_time_verified_lkr,
           (SELECT COALESCE(SUM(total_amount_lkr), 0)::text FROM bookings WHERE booking_status = 'CONFIRMED') AS confirmed_booking_value_lkr,
           (SELECT COALESCE(SUM(GREATEST(total_amount_lkr - verified_paid_lkr, 0)), 0)::text FROM bookings WHERE booking_status = 'CONFIRMED') AS outstanding_confirmed_lkr,
           (SELECT COALESCE(SUM(GREATEST(total_amount_lkr - verified_paid_lkr, 0)), 0)::text FROM bookings WHERE booking_status = 'PENDING_PAYMENT') AS outstanding_pending_lkr`,
        [today, monthPrefix, yearPrefix]
      ),
      query<{ day: string; verified_lkr: string; tx_count: string }>(
        `SELECT payment_date::text AS day, COALESCE(SUM(amount_lkr), 0)::text AS verified_lkr, COUNT(*)::text AS tx_count
         FROM payments
         WHERE payment_date >= ($1::date - INTERVAL '13 days')::date
         GROUP BY payment_date
         ORDER BY payment_date DESC`,
        [today]
      ),
      query<{ month: string; verified_lkr: string; tx_count: string }>(
        `SELECT TO_CHAR(payment_date, 'YYYY-MM') AS month, COALESCE(SUM(amount_lkr), 0)::text AS verified_lkr, COUNT(*)::text AS tx_count
         FROM payments
         GROUP BY 1
         ORDER BY 1 DESC
         LIMIT 12`
      ),
      query<{ year: string; verified_lkr: string; tx_count: string }>(
        `SELECT TO_CHAR(payment_date, 'YYYY') AS year, COALESCE(SUM(amount_lkr), 0)::text AS verified_lkr, COUNT(*)::text AS tx_count
         FROM payments
         GROUP BY 1
         ORDER BY 1 DESC
         LIMIT 5`
      ),
      query<{
        cabin_name: string;
        confirmed_count: string;
        confirmed_value_lkr: string;
        verified_collected_lkr: string;
      }>(
        `SELECT
           c.name AS cabin_name,
           COUNT(b.id) FILTER (WHERE b.booking_status = 'CONFIRMED')::text AS confirmed_count,
           COALESCE(SUM(b.total_amount_lkr) FILTER (WHERE b.booking_status = 'CONFIRMED'), 0)::text AS confirmed_value_lkr,
           COALESCE(SUM(b.verified_paid_lkr), 0)::text AS verified_collected_lkr
         FROM cabins c
         LEFT JOIN bookings b ON b.cabin_id = c.id
         GROUP BY c.id, c.name
         ORDER BY c.id ASC`
      ),
      query<{ booking_status: string; count: string; total_value_lkr: string }>(
        `SELECT booking_status, COUNT(*)::text AS count, COALESCE(SUM(total_amount_lkr), 0)::text AS total_value_lkr
         FROM bookings
         GROUP BY booking_status
         ORDER BY booking_status ASC`
      ),
    ]);

  const s = summaryRes.rows[0];
  return NextResponse.json({
    today,
    summary: {
      dailyVerifiedLkr: Number(s.daily_verified_lkr),
      monthlyVerifiedLkr: Number(s.monthly_verified_lkr),
      yearlyVerifiedLkr: Number(s.yearly_verified_lkr),
      allTimeVerifiedLkr: Number(s.all_time_verified_lkr),
      confirmedBookingValueLkr: Number(s.confirmed_booking_value_lkr),
      outstandingConfirmedLkr: Number(s.outstanding_confirmed_lkr),
      outstandingPendingLkr: Number(s.outstanding_pending_lkr),
    },
    dailyRevenue: dailyRes.rows.map((r) => ({
      day: r.day,
      verifiedLkr: Number(r.verified_lkr),
      txCount: Number(r.tx_count),
    })),
    monthlyRevenue: monthlyRes.rows.map((r) => ({
      month: r.month,
      verifiedLkr: Number(r.verified_lkr),
      txCount: Number(r.tx_count),
    })),
    yearlyRevenue: yearlyRes.rows.map((r) => ({
      year: r.year,
      verifiedLkr: Number(r.verified_lkr),
      txCount: Number(r.tx_count),
    })),
    byCabin: cabinStatsRes.rows.map((r) => ({
      cabinName: r.cabin_name,
      confirmedCount: Number(r.confirmed_count),
      confirmedValueLkr: Number(r.confirmed_value_lkr),
      verifiedCollectedLkr: Number(r.verified_collected_lkr),
    })),
    byStatus: statusStatsRes.rows.map((r) => ({
      status: r.booking_status,
      count: Number(r.count),
      totalValueLkr: Number(r.total_value_lkr),
    })),
  });
}
