import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { AvailabilityError } from '@/lib/booking/availability';
import { recordVerifiedPaymentInTx } from '@/lib/booking/payments';
import { getClientIp, jsonError, parseJsonBody, sanitizePlainText } from '@/lib/security/http';

const uuidSchema = z.string().uuid();

const paymentSchema = z.object({
  amountLkr: z.number().int().positive().max(10_000_000),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.enum(['BANK_DEPOSIT', 'BANK_TRANSFER', 'CASH']),
  referenceNote: z.string().max(200).optional(),
  internalNote: z.string().max(500).optional(),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiAuth(req, {
    rateLimit: { limit: 30, windowSeconds: 60, scope: 'admin:payment' },
  });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid booking identifier.', 400);
  }

  const body = await parseJsonBody(req, 8192);
  if (!body.ok) return body.response;

  const parsed = paymentSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid payment payload.', 400);
  }

  try {
    const result = await recordVerifiedPaymentInTx({
      bookingId: id,
      amountLkr: parsed.data.amountLkr,
      paymentDate: parsed.data.paymentDate,
      method: parsed.data.method,
      referenceNote: parsed.data.referenceNote
        ? sanitizePlainText(parsed.data.referenceNote, 200)
        : null,
      internalNote: parsed.data.internalNote
        ? sanitizePlainText(parsed.data.internalNote, 500)
        : null,
      idempotencyKey: parsed.data.idempotencyKey || null,
      adminId: auth.session.adminId,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ payment: result }, { status: 201 });
  } catch (err) {
    if (err instanceof AvailabilityError) {
      return jsonError(err.message, err.status);
    }
    return jsonError('Unable to record verified payment.', 500);
  }
}
