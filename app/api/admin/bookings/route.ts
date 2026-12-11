import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db/pool';
import { requireAdminApiAuth } from '@/lib/auth/session';
import {
  AvailabilityError,
  createBookingRequest,
  releaseExpiredHolds,
} from '@/lib/booking/availability';
import { getClientIp, jsonError, parseJsonBody, sanitizePlainText } from '@/lib/security/http';

const ALLOWED_STATUSES = new Set([
  'ALL',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED',
]);

const createAdminBookingSchema = z.object({
  cabin: z.union([z.string().min(1).max(32), z.number().int().positive()]),
  stayType: z.enum(['day', 'overnight']),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  guestsCount: z.number().int().min(1).max(10),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z
    .string()
    .trim()
    .min(7)
    .max(30)
    .refine((v) => v.replace(/\D/g, '').length >= 7, 'Phone number must contain at least 7 digits'),
  customerEmail: z.string().trim().email().max(150).optional().or(z.literal('')),
  specialRequests: z.string().max(500).optional(),
  requiredDepositOverrideLkr: z.number().int().min(0).max(10_000_000).optional(),
  internalNotes: z.string().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  await releaseExpiredHolds();

  const statusParam = (req.nextUrl.searchParams.get('status') || 'ALL').toUpperCase();
  const statusFilter = ALLOWED_STATUSES.has(statusParam) ? statusParam : 'ALL';
  const search = (req.nextUrl.searchParams.get('q') || '').trim().slice(0, 80);
  const sortParam = req.nextUrl.searchParams.get('sort') === 'check_in' ? 'b.check_in ASC' : 'b.created_at DESC';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (statusFilter !== 'ALL') {
    params.push(statusFilter);
    conditions.push(`b.booking_status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(
      `(b.booking_reference ILIKE $${idx} OR b.customer_name ILIKE $${idx} OR b.customer_phone ILIKE $${idx})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await query(
    `SELECT b.id, b.booking_reference, b.cabin_id, c.name AS cabin_name,
            b.stay_type, b.check_in::text, b.check_out::text, b.nights,
            b.customer_name, b.customer_phone, b.customer_email, b.guests_count,
            b.total_amount_lkr, b.required_deposit_lkr, b.verified_paid_lkr,
            GREATEST(b.total_amount_lkr - b.verified_paid_lkr, 0) AS remaining_balance_lkr,
            b.booking_status, b.payment_status, b.hold_expires_at, b.source, b.created_at
     FROM bookings b
     JOIN cabins c ON c.id = b.cabin_id
     ${whereClause}
     ORDER BY ${sortParam}
     LIMIT 200`,
    params
  );

  return NextResponse.json({ bookings: res.rows });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 16 * 1024);
  if (!body.ok) return body.response;

  const parsed = createAdminBookingSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid booking input.', 400);
  }

  try {
    const created = await createBookingRequest({
      cabinSlugOrId: parsed.data.cabin,
      stayType: parsed.data.stayType,
      checkIn: parsed.data.checkIn,
      checkOut: parsed.data.checkOut,
      guestsCount: parsed.data.guestsCount,
      customerName: sanitizePlainText(parsed.data.customerName, 120),
      customerPhone: sanitizePlainText(parsed.data.customerPhone, 30),
      customerEmail: parsed.data.customerEmail || null,
      specialRequests: parsed.data.specialRequests
        ? sanitizePlainText(parsed.data.specialRequests, 500)
        : null,
      requiredDepositOverrideLkr: parsed.data.requiredDepositOverrideLkr,
      internalNotes: parsed.data.internalNotes
        ? sanitizePlainText(parsed.data.internalNotes, 1000)
        : null,
      source: 'ADMIN',
      actorAdminId: auth.session.adminId,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ booking: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AvailabilityError) {
      return jsonError(err.message, err.status);
    }
    return jsonError('Unable to create booking.', 500);
  }
}
