import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkDistributedRateLimit } from '@/lib/auth/rate-limit';
import { AvailabilityError, checkAvailability } from '@/lib/booking/availability';
import { getClientIp, isSameOriginRequest, jsonError, parseJsonBody } from '@/lib/security/http';

const availabilitySchema = z.object({
  cabin: z.union([z.string().min(1).max(32), z.number().int().positive()]),
  stayType: z.enum(['day', 'overnight']),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid check-in date format'),
  checkOut: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid check-out date format')
    .optional(),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return jsonError('Forbidden origin.', 403);
  }

  const ip = getClientIp(req);
  const maxRequests = process.env.NODE_ENV === 'production' ? 60 : 200;
  const limit = await checkDistributedRateLimit(`avail:${ip}`, maxRequests, 60);
  if (!limit.allowed) {
    return jsonError('Too many availability checks. Please slow down.', 429, {
      'Retry-After': String(limit.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(req, 4096);
  if (!body.ok) return body.response;

  const parsed = availabilitySchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid availability request.', 400);
  }

  try {
    const result = await checkAvailability({
      cabinSlugOrId: parsed.data.cabin,
      stayType: parsed.data.stayType,
      checkIn: parsed.data.checkIn,
      checkOut: parsed.data.checkOut,
    });

    return NextResponse.json({
      available: result.available,
      reason: result.reason ?? null,
      cabinName: result.cabin.name,
      stayType: result.stayType,
      checkIn: result.checkIn,
      checkOut: result.checkOut,
      nights: result.nights,
      totalAmountLkr: result.totalAmountLkr,
      suggestedDepositLkr: result.suggestedDepositLkr,
    });
  } catch (err) {
    if (err instanceof AvailabilityError) {
      return jsonError(err.message, err.status);
    }
    return jsonError('Unable to check availability right now.', 500);
  }
}
