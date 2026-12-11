import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/security/http';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

function detectRasterImageExt(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiAuth(req);
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError('Invalid upload form payload.', 400);
  }

  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return jsonError('Please choose an image file to upload.', 400);
  }

  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return jsonError('Image must be between 1 byte and 5 MB.', 400);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = detectRasterImageExt(buffer);
  if (!ext) {
    return jsonError('Only JPG, PNG, and WebP images are allowed.', 400);
  }

  const fileName = `${crypto.randomUUID()}.${ext}`;
  const uploadDir = path.join(process.cwd(), 'storage', 'uploads');
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.writeFile(path.join(uploadDir, fileName), buffer, { mode: 0o644 });

  await recordAuditEvent({
    action: 'SITE_IMAGE_UPLOADED',
    actorType: 'ADMIN',
    actorId: auth.session.adminId,
    targetType: 'media',
    targetId: fileName,
    ipAddress: getClientIp(req),
    metadata: { sizeBytes: buffer.length, ext },
  });

  return NextResponse.json({ url: `/api/media/${fileName}` }, { status: 201 });
}
