import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import {
  AvailabilityError,
  confirmBookingInTx,
  releaseExpiredHolds,
} from '@/lib/booking/availability';
import { getClientIp, jsonError, parseJsonBody, sanitizePlainText } from '@/lib/security/http';

const uuidSchema = z.string().uuid();

const patchSchema = z.object({
  action: z.enum(['confirm', 'cancel', 'update']).default('update'),
  requiredDepositLkr: z.number().int().min(0).max(10_000_000).optional(),
  internalNotes: z.string().max(1000).optional(),
  cancellationReason: z.string().max(300).optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid booking identifier.', 400);
  }

  await releaseExpiredHolds();

  const [bookingRes, paymentsRes, auditRes] = await Promise.all([
    query(
      `SELECT b.*, b.check_in::text, b.check_out::text, b.effective_end_date::text,
              c.name AS cabin_name, c.slug AS cabin_slug
       FROM bookings b
       JOIN cabins c ON c.id = b.cabin_id
       WHERE b.id = $1 LIMIT 1`,
      [id]
    ),
    query(
      `SELECT p.id, p.amount_lkr, p.payment_date::text, p.method, p.reference_note, p.internal_note, p.created_at
       FROM payments p
       WHERE p.booking_id = $1
       ORDER BY p.created_at DESC`,
      [id]
    ),
    query(
      `SELECT id, action, actor_type, actor_id, metadata, created_at
       FROM audit_logs
       WHERE target_id = $1 OR (metadata->>'bookingId') = $1
       ORDER BY created_at DESC
       LIMIT 40`,
      [id]
    ),
  ]);

  if (bookingRes.rows.length === 0) {
    return jsonError('Booking not found.', 404);
  }

  return NextResponse.json({
    booking: bookingRes.rows[0],
    payments: paymentsRes.rows,
    auditTrail: auditRes.rows,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid booking identifier.', 400);
  }

  const body = await parseJsonBody(req, 8192);
  if (!body.ok) return body.response;

  const parsed = patchSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid update payload.', 400);
  }

  const ip = getClientIp(req);

  try {
    if (parsed.data.action === 'confirm') {
      const confirmed = await confirmBookingInTx({
        bookingId: id,
        adminId: auth.session.adminId,
        ipAddress: ip,
      });
      return NextResponse.json({ booking: confirmed });
    }

    if (parsed.data.action === 'cancel') {
      const result = await withTransaction(async (client) => {
        const res = await client.query<{
          id: string;
          booking_reference: string;
          booking_status: string;
        }>(
          `SELECT id, booking_reference, booking_status
           FROM bookings WHERE id = $1 FOR UPDATE`,
          [id]
        );
        const row = res.rows[0];
        if (!row) throw new AvailabilityError('Booking not found.', 404);
        if (row.booking_status === 'CANCELLED') {
          throw new AvailabilityError('Booking is already cancelled.', 409);
        }

        const cleanReason = parsed.data.cancellationReason
          ? sanitizePlainText(parsed.data.cancellationReason, 300)
          : null;

        await client.query(
          `UPDATE bookings
           SET booking_status = 'CANCELLED',
               cancelled_at = NOW(),
               hold_expires_at = NULL,
               internal_notes = CASE
                 WHEN $2::text IS NOT NULL AND $2::text <> ''
                 THEN COALESCE(NULLIF(internal_notes, '') || E'\n', '') || 'Cancelled: ' || $2::text
                 ELSE internal_notes
               END,
               updated_at = NOW()
           WHERE id = $1`,
          [id, cleanReason]
        );

        await recordAuditEvent(
          {
            action: 'BOOKING_CANCELLED',
            actorType: 'ADMIN',
            actorId: auth.session.adminId,
            targetType: 'booking',
            targetId: id,
            ipAddress: ip,
            metadata: {
              bookingReference: row.booking_reference,
              previousStatus: row.booking_status,
              reason: cleanReason,
            },
          },
          client
        );

        return { id, bookingReference: row.booking_reference, bookingStatus: 'CANCELLED' };
      });
      return NextResponse.json({ booking: result });
    }

    // Update deposit amount or internal notes.
    const updated = await withTransaction(async (client) => {
      const res = await client.query<{
        id: string;
        booking_reference: string;
        total_amount_lkr: number;
        required_deposit_lkr: number;
      }>(
        `SELECT id, booking_reference, total_amount_lkr, required_deposit_lkr
         FROM bookings WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const row = res.rows[0];
      if (!row) throw new AvailabilityError('Booking not found.', 404);

      const nextDeposit =
        parsed.data.requiredDepositLkr !== undefined
          ? parsed.data.requiredDepositLkr
          : row.required_deposit_lkr;

      if (nextDeposit > row.total_amount_lkr) {
        throw new AvailabilityError(
          'Required deposit cannot exceed total booking amount.',
          400
        );
      }

      const nextNotes =
        parsed.data.internalNotes !== undefined
          ? sanitizePlainText(parsed.data.internalNotes, 1000)
          : undefined;

      await client.query(
        `UPDATE bookings
         SET required_deposit_lkr = $1,
             internal_notes = COALESCE($2, internal_notes),
             updated_at = NOW()
         WHERE id = $3`,
        [nextDeposit, nextNotes ?? null, id]
      );

      await recordAuditEvent(
        {
          action: 'BOOKING_UPDATED',
          actorType: 'ADMIN',
          actorId: auth.session.adminId,
          targetType: 'booking',
          targetId: id,
          ipAddress: ip,
          metadata: {
            bookingReference: row.booking_reference,
            requiredDepositLkr: nextDeposit,
          },
        },
        client
      );

      return { id, requiredDepositLkr: nextDeposit };
    });

    return NextResponse.json({ booking: updated });
  } catch (err) {
    if (err instanceof AvailabilityError) {
      return jsonError(err.message, err.status);
    }
    return jsonError('Unable to update booking.', 500);
  }
}
