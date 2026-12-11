import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { checkMemoryRateLimit } from '@/lib/auth/rate-limit';
import { getClientIp } from '@/lib/security/http';

const SAFE_MEDIA_FILE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ file: string }> }
) {
  const ip = getClientIp(req);
  const maxReq = process.env.NODE_ENV === 'production' ? 240 : 600;
  const limit = checkMemoryRateLimit(`pub:media:${ip}`, maxReq, 60_000);
  if (!limit.allowed) {
    return new NextResponse('Too many requests', {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    });
  }

  const { file } = await context.params;
  if (!SAFE_MEDIA_FILE_RE.test(file)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const filePath = path.join(process.cwd(), 'storage', 'uploads', path.basename(file));
  try {
    const data = await fs.readFile(filePath);
    const ext = file.split('.').pop() || 'jpg';
    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
