import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import { releaseExpiredHolds } from '@/lib/booking/availability';
import { normalizePhoneNumber } from '@/lib/booking/dates';
import { getAppSettings } from '@/lib/booking/settings';
import { buildWhatsAppReceiptUrl } from '@/lib/booking/whatsapp';
import { getClientIp, isSameOriginRequest, jsonError, parseJsonBody } from '@/lib/security/http';

const trackSchema = z.object({
  bookingReference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^KBN-\d{4}-\d{5}$/, 'Enter a valid booking reference (e.g. KBN-2026-00841)'),
  phoneNumber: z
    .string()
    .trim()
    .min(7, 'Enter your registered phone number')
    .max(30)
    .refine((v) => v.replace(/\D/g, '').length >= 7, 'Enter a valid phone number with at least 7 digits'),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const ip = getClientIp(req);
  const maxRequests = process.env.NODE_ENV === 'production' ? 25 : 100;
  const limit = await checkDistributedRateLimit(`track:${ip}`, maxRequests, 600);
  if (!limit.allowed) {
    return jsonError('Too many lookup attempts. Please wait a few minutes.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = trackSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid lookup details.', 400);
  }

  await releaseExpiredHolds();

  const normalizedPhone = normalizePhoneNumber(parsed.data.phoneNumber);
  if (normalizedPhone.length < 7) {
    return jsonError('No matching booking found for those details.', 404);
  }

  const res = await query<{
    id: string;
    booking_reference: string;
    cabin_name: string;
    stay_type: 'day' | 'overnight';
    check_in: string;
    check_out: string;
    nights: number;
    guests_count: number;
    customer_name: string;
    total_amount_lkr: number;
    required_deposit_lkr: number;
    verified_paid_lkr: number;
    booking_status: string;
    payment_status: string;
    hold_expires_at: Date | null;
  }>(
    `SELECT b.id, b.booking_reference, c.name AS cabin_name, b.stay_type,
            b.check_in::text, b.check_out::text, b.nights, b.guests_count,
            b.customer_name, b.total_amount_lkr, b.required_deposit_lkr,
            b.verified_paid_lkr, b.booking_status, b.payment_status, b.hold_expires_at
     FROM bookings b
     JOIN cabins c ON c.id = b.cabin_id
     WHERE b.booking_reference = $1
       AND b.customer_phone_normalized = $2
     LIMIT 1`,
    [parsed.data.bookingReference, normalizedPhone]
  );

  const booking = res.rows[0];
  if (!booking) {
    await recordAuditEvent({
      action: 'PUBLIC_BOOKING_TRACK_FAILED',
      actorType: 'PUBLIC',
      ipAddress: ip,
      metadata: { bookingReference: parsed.data.bookingReference },
    });
    return jsonError('No matching booking found for those details.', 404);
  }

  const settings = await getAppSettings();
  const remainingBalanceLkr = Math.max(
    0,
    booking.total_amount_lkr - booking.verified_paid_lkr
  );
  const canPay =
    remainingBalanceLkr > 0 &&
    (booking.booking_status === 'PENDING_PAYMENT' ||
      booking.booking_status === 'CONFIRMED');

  const whatsappUrl = canPay
    ? buildWhatsAppReceiptUrl({
        whatsappNumber: settings.whatsappNumber,
        bookingReference: booking.booking_reference,
        customerName: booking.customer_name,
        cabinName: booking.cabin_name,
        checkIn: booking.check_in,
        checkOut: booking.check_out,
        depositLkr: Math.max(
          0,
          booking.required_deposit_lkr - booking.verified_paid_lkr
        ) || remainingBalanceLkr,
        instructions: settings.bookingInstructions,
      })
    : null;

  return NextResponse.json({
    booking: {
      bookingReference: booking.booking_reference,
      cabinName: booking.cabin_name,
      stayType: booking.stay_type,
      checkIn: booking.check_in,
      checkOut: booking.check_out,
      nights: booking.nights,
      guestsCount: booking.guests_count,
      bookingStatus: booking.booking_status,
      paymentStatus: booking.payment_status,
      totalAmountLkr: booking.total_amount_lkr,
      requiredDepositLkr: booking.required_deposit_lkr,
      verifiedPaidLkr: booking.verified_paid_lkr,
      remainingBalanceLkr,
      holdExpiresAt: booking.hold_expires_at
        ? booking.hold_expires_at.toISOString()
        : null,
      instructions: settings.bookingInstructions,
      restrictions: settings.bookingRestrictions,
      checkInTime:
        booking.stay_type === 'day'
          ? settings.dayStartTime
          : settings.checkInTime,
      checkOutTime:
        booking.stay_type === 'day'
          ? settings.dayEndTime
          : settings.checkOutTime,
    },
    bankDetails: canPay
      ? {
          bankName: settings.bankName,
          accountHolder: settings.accountHolder,
          accountNumber: settings.accountNumber,
          bankBranch: settings.bankBranch,
        }
      : null,
    whatsappUrl,
  });
}
