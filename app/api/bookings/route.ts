import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import { AvailabilityError, createBookingRequest } from '@/lib/booking/availability';
import { buildWhatsAppReceiptUrl } from '@/lib/booking/whatsapp';
import {
  getClientIp,
  isSameOriginRequest,
  jsonError,
  parseJsonBody,
  sanitizePlainText,
} from '@/lib/security/http';

const createPublicBookingSchema = z.object({
  cabin: z.union([z.string().min(1).max(32), z.number().int().positive()]),
  stayType: z.enum(['day', 'overnight']),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid check-in date format'),
  checkOut: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid check-out date format')
    .optional(),
  guestsCount: z.number().int().min(1).max(10),
  customerName: z.string().trim().min(2, 'Please enter your full name').max(120),
  customerPhone: z
    .string()
    .trim()
    .min(7, 'Please enter a valid phone number')
    .max(30)
    .refine((v) => v.replace(/\D/g, '').length >= 7, 'Please enter a valid phone number with at least 7 digits'),
  customerEmail: z
    .string()
    .trim()
    .email('Please enter a valid email address')
    .max(150)
    .optional()
    .or(z.literal('')),
  specialRequests: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const ip = getClientIp(req);
  const maxRequests = process.env.NODE_ENV === 'production' ? 25 : 100;
  const limit = await checkDistributedRateLimit(`book:${ip}`, maxRequests, 600);
  if (!limit.allowed) {
    return jsonError('Too many booking requests. Please try again shortly.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(req, 12 * 1024);
  if (!body.ok) return body.response;

  const parsed = createPublicBookingSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid booking details.', 400);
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
      source: 'PUBLIC',
      ipAddress: ip,
    });

    const whatsappUrl = buildWhatsAppReceiptUrl({
      whatsappNumber: created.settings.whatsappNumber,
      bookingReference: created.bookingReference,
      customerName: created.customerName,
      cabinName: created.cabinName,
      checkIn: created.checkIn,
      checkOut: created.checkOut,
      depositLkr: created.requiredDepositLkr,
      instructions: created.settings.bookingInstructions,
    });

    return NextResponse.json(
      {
        booking: {
          bookingReference: created.bookingReference,
          cabinName: created.cabinName,
          stayType: created.stayType,
          checkIn: created.checkIn,
          checkOut: created.checkOut,
          nights: created.nights,
          guestsCount: created.guestsCount,
          totalAmountLkr: created.totalAmountLkr,
          requiredDepositLkr: created.requiredDepositLkr,
          verifiedPaidLkr: created.verifiedPaidLkr,
          remainingBalanceLkr: created.remainingBalanceLkr,
          bookingStatus: created.bookingStatus,
          paymentStatus: created.paymentStatus,
          holdExpiresAt: created.holdExpiresAt,
        },
        bankDetails: {
          bankName: created.settings.bankName,
          accountHolder: created.settings.accountHolder,
          accountNumber: created.settings.accountNumber,
          bankBranch: created.settings.bankBranch,
          instructions: created.settings.bookingInstructions,
        },
        whatsappUrl,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AvailabilityError) {
      return jsonError(err.message, err.status);
    }
    return jsonError('Unable to submit booking request right now.', 500);
  }
}
