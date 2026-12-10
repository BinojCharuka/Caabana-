import { withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { AvailabilityError } from '@/lib/booking/availability';
import { isValidIsoDate } from '@/lib/booking/dates';

if (typeof window !== 'undefined') {
  throw new Error('lib/booking/payments must never be imported in client-side code.');
}

export type PaymentMethod = 'BANK_DEPOSIT' | 'BANK_TRANSFER' | 'CASH';

export interface RecordPaymentInput {
  bookingId: string;
  amountLkr: number;
  paymentDate: string;
  method: PaymentMethod;
  referenceNote?: string | null;
  internalNote?: string | null;
  idempotencyKey?: string | null;
  adminId: string;
  ipAddress: string;
}

export async function recordVerifiedPaymentInTx(input: RecordPaymentInput) {
  if (!Number.isInteger(input.amountLkr) || input.amountLkr <= 0) {
    throw new AvailabilityError('Payment amount must be a positive integer.', 400);
  }
  if (!isValidIsoDate(input.paymentDate)) {
    throw new AvailabilityError('Invalid payment date.', 400);
  }

  try {
    return await withTransaction(
      async (client) => {
        if (input.idempotencyKey) {
          const dup = await client.query<{ id: string }>(
            'SELECT id FROM payments WHERE idempotency_key = $1 LIMIT 1',
            [input.idempotencyKey]
          );
          if (dup.rows.length > 0) {
            throw new AvailabilityError(
              'Duplicate payment submission detected (already recorded).',
              409
            );
          }
        }

        const bookingRes = await client.query<{
          id: string;
          booking_reference: string;
          total_amount_lkr: number;
          verified_paid_lkr: number;
          booking_status: string;
        }>(
          `SELECT id, booking_reference, total_amount_lkr, verified_paid_lkr, booking_status
           FROM bookings
           WHERE id = $1
           FOR UPDATE`,
          [input.bookingId]
        );

        const booking = bookingRes.rows[0];
        if (!booking) {
          throw new AvailabilityError('Booking not found.', 404);
        }
        if (booking.booking_status === 'CANCELLED') {
          throw new AvailabilityError(
            'Cannot record payment for a cancelled booking.',
            409
          );
        }

        const sumRes = await client.query<{ total_paid: string }>(
          'SELECT COALESCE(SUM(amount_lkr), 0)::text AS total_paid FROM payments WHERE booking_id = $1',
          [booking.id]
        );
        const currentPaid = Number(sumRes.rows[0]?.total_paid ?? '0');
        const nextPaid = currentPaid + input.amountLkr;

        if (nextPaid > booking.total_amount_lkr) {
          throw new AvailabilityError(
            `Payment exceeds remaining balance (LKR ${(booking.total_amount_lkr - currentPaid).toLocaleString('en-LK')}).`,
            400
          );
        }

        const paymentRes = await client.query<{ id: string; created_at: Date }>(
          `INSERT INTO payments (
             booking_id, amount_lkr, payment_date, method,
             reference_note, internal_note, recorded_by_admin_id, idempotency_key
           ) VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)
           RETURNING id, created_at`,
          [
            booking.id,
            input.amountLkr,
            input.paymentDate,
            input.method,
            input.referenceNote || null,
            input.internalNote || null,
            input.adminId,
            input.idempotencyKey || null,
          ]
        );

        const nextPaymentStatus =
          nextPaid >= booking.total_amount_lkr
            ? 'PAID'
            : nextPaid > 0
            ? 'PARTIAL'
            : 'UNPAID';

        await client.query(
          `UPDATE bookings
           SET verified_paid_lkr = $1,
               payment_status = $2,
               updated_at = NOW()
           WHERE id = $3`,
          [nextPaid, nextPaymentStatus, booking.id]
        );

        await recordAuditEvent(
          {
            action: 'PAYMENT_VERIFIED',
            actorType: 'ADMIN',
            actorId: input.adminId,
            targetType: 'payment',
            targetId: paymentRes.rows[0].id,
            ipAddress: input.ipAddress,
            metadata: {
              bookingId: booking.id,
              bookingReference: booking.booking_reference,
              amountLkr: input.amountLkr,
              method: input.method,
              paymentDate: input.paymentDate,
              newVerifiedPaidLkr: nextPaid,
              paymentStatus: nextPaymentStatus,
            },
          },
          client
        );

        return {
          paymentId: paymentRes.rows[0].id,
          verifiedPaidLkr: nextPaid,
          remainingBalanceLkr: booking.total_amount_lkr - nextPaid,
          paymentStatus: nextPaymentStatus,
        };
      },
      { isolationLevel: 'SERIALIZABLE' }
    );
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505' || pgCode === '40001') {
      throw new AvailabilityError(
        'Duplicate or concurrent payment submission detected.',
        409
      );
    }
    throw err;
  }
}
