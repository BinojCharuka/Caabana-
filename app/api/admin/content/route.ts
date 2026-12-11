import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withTransaction } from '@/lib/db/pool';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { getActiveCabins, getSiteContent } from '@/lib/booking/settings';
import { safeImageUrlSchema, siteContentSchema } from '@/lib/booking/site-content';
import { getClientIp, jsonError, parseJsonBody, sanitizePlainText } from '@/lib/security/http';

const cabinUpdateSchema = z.object({
  id: z.number().int().positive(),
  tagline: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(500),
  imageUrl: safeImageUrlSchema,
  photoCaption: z.string().trim().min(1).max(100),
  dayPriceLkr: z.number().int().min(500).max(1_000_000),
  nightPriceLkr: z.number().int().min(500).max(1_000_000),
  maxGuests: z.number().int().min(1).max(10),
});

const putContentSchema = z.object({
  content: siteContentSchema,
  cabins: z.array(cabinUpdateSchema).min(1).max(10),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiAuth(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const [cabins, content] = await Promise.all([
    getActiveCabins(),
    getSiteContent(),
  ]);

  return NextResponse.json({ cabins, content });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(req, 64 * 1024);
  if (!body.ok) return body.response;

  const parsed = putContentSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || 'Invalid site content payload.', 400);
  }

  const { content, cabins } = parsed.data;
  const ip = getClientIp(req);

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO site_content (singleton_guard, content, updated_at)
       VALUES (TRUE, $1::jsonb, NOW())
       ON CONFLICT (singleton_guard)
       DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()`,
      [JSON.stringify(content)]
    );

    for (const c of cabins) {
      await client.query(
        `UPDATE cabins
         SET tagline = $1,
             description = $2,
             image_url = $3,
             photo_caption = $4,
             day_price_lkr = $5,
             night_price_lkr = $6,
             max_guests = $7,
             updated_at = NOW()
         WHERE id = $8`,
        [
          sanitizePlainText(c.tagline, 160),
          sanitizePlainText(c.description, 500),
          c.imageUrl,
          sanitizePlainText(c.photoCaption, 100),
          c.dayPriceLkr,
          c.nightPriceLkr,
          c.maxGuests,
          c.id,
        ]
      );
    }

    await recordAuditEvent(
      {
        action: 'SITE_CONTENT_UPDATED',
        actorType: 'ADMIN',
        actorId: auth.session.adminId,
        targetType: 'site_content',
        targetId: 'singleton',
        ipAddress: ip,
        metadata: {
          slidesCount: content.slides.length,
          cabinsUpdated: cabins.length,
          momentsCount: content.moments.length,
        },
      },
      client
    );
  });

  const [updatedCabins, updatedContent] = await Promise.all([
    getActiveCabins(),
    getSiteContent(),
  ]);
  return NextResponse.json({ cabins: updatedCabins, content: updatedContent });
}
