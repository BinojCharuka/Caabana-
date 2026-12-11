import type { PoolClient } from 'pg';
import { withTransaction, query } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { generateBookingReference } from '@/lib/security/crypto';
import {
  addDaysIso,
  diffDaysIso,
  formatDbDate,
  isValidIsoDate,
  normalizePhoneNumber,
  todayInAppTimezone,
} from '@/lib/booking/dates';
import { getAppSettings, type AppSettingsRecord, type CabinRecord } from '@/lib/booking/settings';

if (typeof window !== 'undefined') {
  throw new Error('lib/booking/availability must never be imported in client-side code.');
}

export type StayType = 'day' | 'overnight';

export interface AvailabilityInput {
  cabinSlugOrId: string | number;
  stayType: StayType;
  checkIn: string;
  checkOut?: string;
}

export interface AvailabilityResult {
  available: boolean;
  reason?: string;
  cabin: CabinRecord;
  stayType: StayType;
  checkIn: string;
  checkOut: string;
  effectiveEndDate: string;
  nights: number;
  totalAmountLkr: number;
  suggestedDepositLkr: number;
  settings: AppSettingsRecord;
  conflictingStatus?: 'CONFIRMED' | 'PENDING_PAYMENT';
}

export async function releaseExpiredHolds(client?: PoolClient): Promise<number> {
  const sql = `
    UPDATE bookings
    SET booking_status = 'EXPIRED', updated_at = NOW()
    WHERE booking_status = 'PENDING_PAYMENT'
      AND hold_expires_at IS NOT NULL
      AND hold_expires_at <= NOW()
  `;
  const res = client ? await client.query(sql) : await query(sql);
  return res.rowCount ?? 0;
}

export async function resolveCabin(
  cabinSlugOrId: string | number,
  client?: PoolClient
): Promise<CabinRecord | null> {
  const isNumeric = typeof cabinSlugOrId === 'number' || /^\d+$/.test(String(cabinSlugOrId));
  const sql = isNumeric
    ? `SELECT id, slug, name, tagline, description, day_price_lkr, night_price_lkr, max_guests, image_url, photo_caption, is_active
       FROM cabins WHERE id = $1 LIMIT 1`
    : `SELECT id, slug, name, tagline, description, day_price_lkr, night_price_lkr, max_guests, image_url, photo_caption, is_active
       FROM cabins WHERE LOWER(slug) = LOWER($1) OR LOWER(name) = LOWER($1) LIMIT 1`;

  const param = isNumeric ? Number(cabinSlugOrId) : String(cabinSlugOrId).trim();
  const res = client ? await client.query(sql, [param]) : await query(sql, [param]);
  const r = res.rows[0];
  if (!r) return null;
  return {
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    tagline: String(r.tagline),
    description: String(r.description),
    dayPriceLkr: Number(r.day_price_lkr),
    nightPriceLkr: Number(r.night_price_lkr),
    maxGuests: Number(r.max_guests),
    imageUrl: String(r.image_url || '/images/hero.webp'),
    photoCaption: String(r.photo_caption || ''),
    isActive: Boolean(r.is_active),
  };
}

export function validateStayDates(params: {
  stayType: StayType;
  checkIn: string;
  checkOut?: string;
  allowPast?: boolean;
}):
  | {
      ok: true;
      checkIn: string;
      checkOut: string;
      effectiveEndDate: string;
      nights: number;
    }
  | { ok: false; error: string } {
  const { stayType, checkIn, checkOut, allowPast } = params;
  if (!isValidIsoDate(checkIn)) {
    return { ok: false, error: 'Invalid check-in date.' };
  }

  const today = todayInAppTimezone();
  if (!allowPast && checkIn < today) {
    return { ok: false, error: 'Check-in date cannot be in the past.' };
  }

  const maxHorizon = addDaysIso(today, 365);
  if (checkIn > maxHorizon) {
    return { ok: false, error: 'Bookings can be made up to 365 days in advance.' };
  }

  if (stayType === 'day') {
    if (checkOut && checkOut !== checkIn) {
      return { ok: false, error: 'Day retreat check-out must match the check-in date.' };
    }
    return {
      ok: true,
      checkIn,
      checkOut: checkIn,
      effectiveEndDate: addDaysIso(checkIn, 1),
      nights: 0,
    };
  }

  const resolvedOut = checkOut || addDaysIso(checkIn, 1);
  if (!isValidIsoDate(resolvedOut)) {
    return { ok: false, error: 'Invalid check-out date.' };
  }
  const nights = diffDaysIso(checkIn, resolvedOut);
  if (nights < 1) {
    return { ok: false, error: 'Overnight stays require check-out after check-in.' };
  }
  if (nights > 30) {
    return { ok: false, error: 'Maximum stay length is 30 nights per booking.' };
  }

  return {
    ok: true,
    checkIn,
    checkOut: resolvedOut,
    effectiveEndDate: resolvedOut,
    nights,
  };
}

export async function checkAvailabilityInTx(
  client: PoolClient,
  input: AvailabilityInput & { allowPast?: boolean; ignoreBookingId?: string }
): Promise<AvailabilityResult> {
  await releaseExpiredHolds(client);

  const cabin = await resolveCabin(input.cabinSlugOrId, client);
  if (!cabin || !cabin.isActive) {
    throw new AvailabilityError('Selected cabin is unavailable.', 404);
  }

  const settings = await getAppSettings(client);
  const dates = validateStayDates({
    stayType: input.stayType,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    allowPast: input.allowPast,
  });

  if (!dates.ok) {
    throw new AvailabilityError(dates.error, 400);
  }

  const totalAmountLkr =
    input.stayType === 'day'
      ? cabin.dayPriceLkr
      : cabin.nightPriceLkr * dates.nights;
  const suggestedDepositLkr = Math.round(
    (totalAmountLkr * settings.defaultDepositPercent) / 100
  );

  // If same-day turnaround is disabled, pad the range by 1 day on the end.
  const rangeEnd = settings.allowSameDayTurnaround
    ? dates.effectiveEndDate
    : addDaysIso(dates.effectiveEndDate, 1);

  const overlapRes = await client.query<{
    id: string;
    booking_status: 'CONFIRMED' | 'PENDING_PAYMENT';
  }>(
    `SELECT id, booking_status
     FROM bookings
     WHERE cabin_id = $1
       AND ($4::uuid IS NULL OR id <> $4::uuid)
       AND (
         booking_status = 'CONFIRMED'
         OR (
           booking_status = 'PENDING_PAYMENT'
           AND (hold_expires_at IS NULL OR hold_expires_at > NOW())
         )
       )
       AND daterange(check_in, effective_end_date, '[)') && daterange($2::date, $3::date, '[)')
     ORDER BY CASE WHEN booking_status = 'CONFIRMED' THEN 0 ELSE 1 END
     LIMIT 1`,
    [cabin.id, dates.checkIn, rangeEnd, input.ignoreBookingId ?? null]
  );

  const conflict = overlapRes.rows[0];
  if (conflict) {
    const reason =
      conflict.booking_status === 'CONFIRMED'
        ? `${cabin.name} is already booked for those dates.`
        : `${cabin.name} currently has an active temporary hold for those dates.`;
    return {
      available: false,
      reason,
      cabin,
      stayType: input.stayType,
      checkIn: dates.checkIn,
      checkOut: dates.checkOut,
      effectiveEndDate: dates.effectiveEndDate,
      nights: dates.nights,
      totalAmountLkr,
      suggestedDepositLkr,
      settings,
      conflictingStatus: conflict.booking_status,
    };
  }

  return {
    available: true,
    cabin,
    stayType: input.stayType,
    checkIn: dates.checkIn,
    checkOut: dates.checkOut,
    effectiveEndDate: dates.effectiveEndDate,
    nights: dates.nights,
    totalAmountLkr,
    suggestedDepositLkr,
    settings,
  };
}

export class AvailabilityError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function checkAvailability(
  input: AvailabilityInput
): Promise<AvailabilityResult> {
  return withTransaction(async (client) => checkAvailabilityInTx(client, input), {
    isolationLevel: 'READ COMMITTED',
  });
}

export interface CreateBookingRequestInput {
  cabinSlugOrId: string | number;
  stayType: StayType;
  checkIn: string;
  checkOut?: string;
  guestsCount: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  specialRequests?: string | null;
  requiredDepositOverrideLkr?: number;
  internalNotes?: string | null;
  source?: 'PUBLIC' | 'ADMIN';
  actorAdminId?: string;
  ipAddress?: string;
}

export interface CreatedBookingSummary {
  id: string;
  bookingReference: string;
  cabinId: number;
  cabinName: string;
  stayType: StayType;
  checkIn: string;
  checkOut: string;
  nights: number;
  guestsCount: number;
  customerName: string;
  customerPhone: string;
  totalAmountLkr: number;
  requiredDepositLkr: number;
  verifiedPaidLkr: number;
  remainingBalanceLkr: number;
  bookingStatus: string;
  paymentStatus: string;
  holdExpiresAt: string | null;
  settings: AppSettingsRecord;
}

export async function createBookingRequest(
  input: CreateBookingRequestInput
): Promise<CreatedBookingSummary> {
  try {
    return await withTransaction(
      async (client) => {
      // Lock cabin row first to serialize concurrent requests for the same cabin.
      const resolvedCabin = await resolveCabin(input.cabinSlugOrId, client);
      if (!resolvedCabin || !resolvedCabin.isActive) {
        throw new AvailabilityError('Selected cabin is unavailable.', 404);
      }
      await client.query('SELECT id FROM cabins WHERE id = $1 FOR UPDATE', [
        resolvedCabin.id,
      ]);

      const avail = await checkAvailabilityInTx(client, {
        cabinSlugOrId: resolvedCabin.id,
        stayType: input.stayType,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
      });

      if (!avail.available) {
        throw new AvailabilityError(
          avail.reason || 'Selected dates are no longer available.',
          409
        );
      }

      if (input.guestsCount < 1 || input.guestsCount > avail.cabin.maxGuests) {
        throw new AvailabilityError(
          `${avail.cabin.name} accommodates 1 to ${avail.cabin.maxGuests} guests.`,
          400
        );
      }

      const requiredDeposit =
        input.requiredDepositOverrideLkr !== undefined
          ? Math.min(Math.max(0, Math.round(input.requiredDepositOverrideLkr)), avail.totalAmountLkr)
          : avail.suggestedDepositLkr;

      const phoneNormalized = normalizePhoneNumber(input.customerPhone);
      if (phoneNormalized.length < 7) {
        throw new AvailabilityError('Please enter a valid phone number.', 400);
      }

      // Generate collision-free non-sequential booking reference.
      const year = Number(avail.checkIn.slice(0, 4)) || new Date().getFullYear();
      let bookingReference = generateBookingReference(year);
      for (let attempt = 0; attempt < 5; attempt++) {
        const dup = await client.query(
          'SELECT 1 FROM bookings WHERE booking_reference = $1 LIMIT 1',
          [bookingReference]
        );
        if (dup.rows.length === 0) break;
        bookingReference = generateBookingReference(year);
      }

      const holdMinutes = avail.settings.holdExpirationMinutes;
      const insertRes = await client.query<{
        id: string;
        booking_reference: string;
        hold_expires_at: Date | null;
      }>(
        `INSERT INTO bookings (
           booking_reference, cabin_id, stay_type, check_in, check_out, effective_end_date, nights,
           customer_name, customer_phone, customer_phone_normalized, customer_email,
           guests_count, special_requests,
           total_amount_lkr, required_deposit_lkr, verified_paid_lkr,
           booking_status, payment_status, hold_expires_at, internal_notes, source
         ) VALUES (
           $1, $2, $3, $4::date, $5::date, $6::date, $7,
           $8, $9, $10, $11,
           $12, $13,
           $14, $15, 0,
           'PENDING_PAYMENT', 'UNPAID', NOW() + ($16 || ' minutes')::interval, $17, $18
         )
         RETURNING id, booking_reference, hold_expires_at`,
        [
          bookingReference,
          avail.cabin.id,
          avail.stayType,
          avail.checkIn,
          avail.checkOut,
          avail.effectiveEndDate,
          avail.nights,
          input.customerName,
          input.customerPhone,
          phoneNormalized,
          input.customerEmail || null,
          input.guestsCount,
          input.specialRequests || null,
          avail.totalAmountLkr,
          requiredDeposit,
          String(holdMinutes),
          input.internalNotes || null,
          input.source ?? 'PUBLIC',
        ]
      );

      const created = insertRes.rows[0];
      await recordAuditEvent(
        {
          action:
            input.source === 'ADMIN'
              ? 'ADMIN_BOOKING_CREATED'
              : 'PUBLIC_BOOKING_REQUESTED',
          actorType: input.source === 'ADMIN' ? 'ADMIN' : 'PUBLIC',
          actorId: input.actorAdminId ?? null,
          targetType: 'booking',
          targetId: created.id,
          ipAddress: input.ipAddress ?? null,
          metadata: {
            bookingReference: created.booking_reference,
            cabin: avail.cabin.name,
            stayType: avail.stayType,
            checkIn: avail.checkIn,
            checkOut: avail.checkOut,
            totalAmountLkr: avail.totalAmountLkr,
            requiredDepositLkr: requiredDeposit,
          },
        },
        client
      );

      return {
        id: created.id,
        bookingReference: created.booking_reference,
        cabinId: avail.cabin.id,
        cabinName: avail.cabin.name,
        stayType: avail.stayType,
        checkIn: avail.checkIn,
        checkOut: avail.checkOut,
        nights: avail.nights,
        guestsCount: input.guestsCount,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        totalAmountLkr: avail.totalAmountLkr,
        requiredDepositLkr: requiredDeposit,
        verifiedPaidLkr: 0,
        remainingBalanceLkr: avail.totalAmountLkr,
        bookingStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        holdExpiresAt: created.hold_expires_at
          ? created.hold_expires_at.toISOString()
          : null,
        settings: avail.settings,
      };
      },
      { isolationLevel: 'SERIALIZABLE' }
    );
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '40001' || pgCode === '23P01' || pgCode === '23505') {
      throw new AvailabilityError(
        'Selected dates are no longer available due to a concurrent reservation.',
        409
      );
    }
    throw err;
  }
}

export async function confirmBookingInTx(params: {
  bookingId: string;
  adminId: string;
  ipAddress: string;
}): Promise<{ id: string; bookingReference: string; bookingStatus: string }> {
  try {
    return await withTransaction(
      async (client) => {
      await releaseExpiredHolds(client);

      const bookingRes = await client.query<{
        id: string;
        booking_reference: string;
        cabin_id: number;
        stay_type: StayType;
        check_in: Date | string;
        check_out: Date | string;
        effective_end_date: Date | string;
        required_deposit_lkr: number;
        verified_paid_lkr: number;
        booking_status: string;
      }>(
        `SELECT id, booking_reference, cabin_id, stay_type, check_in, check_out, effective_end_date,
                required_deposit_lkr, verified_paid_lkr, booking_status
         FROM bookings
         WHERE id = $1
         FOR UPDATE`,
        [params.bookingId]
      );

      const booking = bookingRes.rows[0];
      if (!booking) {
        throw new AvailabilityError('Booking not found.', 404);
      }

      if (booking.booking_status === 'CONFIRMED') {
        throw new AvailabilityError('Booking is already confirmed.', 409);
      }
      if (booking.booking_status === 'CANCELLED') {
        throw new AvailabilityError('Cancelled bookings cannot be confirmed.', 409);
      }

      // Lock the cabin row to serialize concurrent confirmations.
      await client.query('SELECT id FROM cabins WHERE id = $1 FOR UPDATE', [
        booking.cabin_id,
      ]);

      if (booking.verified_paid_lkr < booking.required_deposit_lkr) {
        throw new AvailabilityError(
          `Cannot confirm: verified payments (LKR ${booking.verified_paid_lkr.toLocaleString('en-LK')}) are below the required deposit (LKR ${booking.required_deposit_lkr.toLocaleString('en-LK')}).`,
          400
        );
      }

      const settings = await getAppSettings(client);
      const checkInStr = formatDbDate(booking.check_in);
      const effEndStr = formatDbDate(booking.effective_end_date);
      const rangeEnd = settings.allowSameDayTurnaround
        ? effEndStr
        : addDaysIso(effEndStr, 1);

      const conflictRes = await client.query<{ booking_reference: string }>(
        `SELECT booking_reference
         FROM bookings
         WHERE cabin_id = $1
           AND id <> $2
           AND booking_status = 'CONFIRMED'
           AND daterange(check_in, effective_end_date, '[)') && daterange($3::date, $4::date, '[)')
         LIMIT 1`,
        [booking.cabin_id, booking.id, checkInStr, rangeEnd]
      );

      if (conflictRes.rows.length > 0) {
        throw new AvailabilityError(
          `Cannot confirm: dates now overlap confirmed booking ${conflictRes.rows[0].booking_reference}.`,
          409
        );
      }

      await client.query(
        `UPDATE bookings
         SET booking_status = 'CONFIRMED',
             confirmed_at = NOW(),
             hold_expires_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [booking.id]
      );

      await recordAuditEvent(
        {
          action: 'BOOKING_CONFIRMED',
          actorType: 'ADMIN',
          actorId: params.adminId,
          targetType: 'booking',
          targetId: booking.id,
          ipAddress: params.ipAddress,
          metadata: {
            bookingReference: booking.booking_reference,
            verifiedPaidLkr: booking.verified_paid_lkr,
            requiredDepositLkr: booking.required_deposit_lkr,
          },
        },
        client
      );

      return {
        id: booking.id,
        bookingReference: booking.booking_reference,
        bookingStatus: 'CONFIRMED',
      };
      },
      { isolationLevel: 'SERIALIZABLE' }
    );
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '40001' || pgCode === '23P01') {
      throw new AvailabilityError(
        'Cannot confirm: dates overlap another confirmed reservation.',
        409
      );
    }
    throw err;
  }
}
