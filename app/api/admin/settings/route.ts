import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { getActiveCabins, getAppSettings } from '@/lib/booking/settings';
import { getClientIp, jsonError, parseJsonBody, sanitizePlainText } from '@/lib/security/http';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format');

const updateSettingsSchema = z.object({
  bankName: z.string().trim().min(2).max(120),
  accountHolder: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().min(4).max(40),
  bankBranch: z.string().trim().min(2).max(120),
  whatsappNumber: z
    .string()
    .trim()
    .regex(/^\d{9,15}$/, 'WhatsApp number must be 9-15 digits with country code (e.g. 94771234567)'),
  checkInTime: timeSchema,
  checkOutTime: timeSchema,
  dayStartTime: timeSchema,
  dayEndTime: timeSchema,
  defaultDepositPercent: z.number().int().min(1).max(100),
  holdExpirationMinutes: z.number().int().min(15).max(10080),
  allowSameDayTurnaround: z.boolean(),
  bookingRestrictions: z.string().trim().min(5).max(600),
  bookingInstructions: z.string().trim().min(5).max(800),
  cabins: z
    .array(
      z.object({
        id: z.number().int().positive(),
        dayPriceLkr: z.number().int().min(500).max(1_000_000),
        nightPriceLkr: z.number().int().min(500).max(1_000_000),
        maxGuests: z.number().int().min(1).max(10),
      })
    )
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const [settings, cabins] = await Promise.all([
    getAppSettings(),
    getActiveCabins(),
  ]);

  return NextResponse.json({
    settings,
    cabins,
    admin: {
      username: auth.session.username,
      mfaEnabled: auth.session.mfaEnabled,
      lastLoginAt: auth.session.lastLoginAt,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 16 * 1024);
  if (!body.ok) return body.response;

  const parsed = updateSettingsSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid settings payload.', 400);
  }

  const d = parsed.data;
  const ip = getClientIp(req);

  await withTransaction(async (client) => {
    const prevSettings = await getAppSettings(client);
    const prevCabins = await getActiveCabins(client);

    await client.query(
      `UPDATE app_settings
       SET bank_name = $1,
           account_holder = $2,
           account_number = $3,
           bank_branch = $4,
           whatsapp_number = $5,
           check_in_time = $6,
           check_out_time = $7,
           day_start_time = $8,
           day_end_time = $9,
           default_deposit_percent = $10,
           hold_expiration_minutes = $11,
           allow_same_day_turnaround = $12,
           booking_restrictions = $13,
           booking_instructions = $14,
           updated_at = NOW()
       WHERE singleton_guard = TRUE`,
      [
        sanitizePlainText(d.bankName, 120),
        sanitizePlainText(d.accountHolder, 120),
        sanitizePlainText(d.accountNumber, 40),
        sanitizePlainText(d.bankBranch, 120),
        d.whatsappNumber,
        d.checkInTime,
        d.checkOutTime,
        d.dayStartTime,
        d.dayEndTime,
        d.defaultDepositPercent,
        d.holdExpirationMinutes,
        d.allowSameDayTurnaround,
        sanitizePlainText(d.bookingRestrictions, 600),
        sanitizePlainText(d.bookingInstructions, 800),
      ]
    );

    const bankChanged =
      prevSettings.bankName !== d.bankName ||
      prevSettings.accountHolder !== d.accountHolder ||
      prevSettings.accountNumber !== d.accountNumber ||
      prevSettings.bankBranch !== d.bankBranch;

    if (bankChanged) {
      await recordAuditEvent(
        {
          action: 'BANK_DETAILS_UPDATED',
          actorType: 'ADMIN',
          actorId: auth.session.adminId,
          targetType: 'app_settings',
          targetId: 'singleton',
          ipAddress: ip,
          metadata: {
            bankName: d.bankName,
            bankBranch: d.bankBranch,
            accountNumberLast4: d.accountNumber.slice(-4),
          },
        },
        client
      );
    }

    if (d.cabins && d.cabins.length > 0) {
      for (const c of d.cabins) {
        const before = prevCabins.find((x) => x.id === c.id);
        await client.query(
          `UPDATE cabins
           SET day_price_lkr = $1, night_price_lkr = $2, max_guests = $3, updated_at = NOW()
           WHERE id = $4`,
          [c.dayPriceLkr, c.nightPriceLkr, c.maxGuests, c.id]
        );
        if (
          before &&
          (before.dayPriceLkr !== c.dayPriceLkr ||
            before.nightPriceLkr !== c.nightPriceLkr)
        ) {
          await recordAuditEvent(
            {
              action: 'PRICING_UPDATED',
              actorType: 'ADMIN',
              actorId: auth.session.adminId,
              targetType: 'cabin',
              targetId: String(c.id),
              ipAddress: ip,
              metadata: {
                cabin: before.name,
                prevDayLkr: before.dayPriceLkr,
                nextDayLkr: c.dayPriceLkr,
                prevNightLkr: before.nightPriceLkr,
                nextNightLkr: c.nightPriceLkr,
              },
            },
            client
          );
        }
      }
    }

    await recordAuditEvent(
      {
        action: 'SETTINGS_UPDATED',
        actorType: 'ADMIN',
        actorId: auth.session.adminId,
        targetType: 'app_settings',
        targetId: 'singleton',
        ipAddress: ip,
        metadata: {
          defaultDepositPercent: d.defaultDepositPercent,
          holdExpirationMinutes: d.holdExpirationMinutes,
          allowSameDayTurnaround: d.allowSameDayTurnaround,
        },
      },
      client
    );
  });

  const [settings, cabins] = await Promise.all([
    getAppSettings(),
    getActiveCabins(),
  ]);
  return NextResponse.json({ settings, cabins });
}
