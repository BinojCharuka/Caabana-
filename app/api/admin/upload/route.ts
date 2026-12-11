import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { recordAuditEvent } from '@/lib/audit';
import { requireAdminApiAuth } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/security/http';
import {
  isImageHubConfigured,
  uploadToImageHubStorage,
} from '@/lib/storage/imagehub';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_BY_EXT: Record<'jpg' | 'png' | 'webp', string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function detectRasterImageExt(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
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
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdminApiAuth(req, {
      rateLimit: { limit: 25, windowSeconds: 300, scope: 'admin:upload' },
    });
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

    const safeFilename = `${crypto.randomUUID()}.${ext}`;
    const ip = getClientIp(req);

    if (isImageHubConfigured()) {
      try {
        const uploaded = await uploadToImageHubStorage({
          buffer,
          filename: file.name || safeFilename,
          mimeType: MIME_BY_EXT[ext],
        });

        await recordAuditEvent({
          action: 'SITE_IMAGE_UPLOADED',
          actorType: 'ADMIN',
          actorId: auth.session.adminId,
          targetType: 'media',
          targetId: uploaded.fileId || safeFilename,
          ipAddress: ip,
          metadata: { provider: 'imagehub', sizeBytes: buffer.length, ext },
        });

        return NextResponse.json(
          { url: uploaded.url, provider: 'imagehub' },
          { status: 201 }
        );
      } catch (err) {
        return jsonError(
          err instanceof Error ? err.message : 'Cloud storage upload failed.',
          502
        );
      }
    }

    if (process.env.VERCEL === '1') {
      return jsonError(
        'Cloud image storage is not configured. Set IMAGEHUB_PROJECT_ID, IMAGEHUB_API_KEY, and IMAGEHUB_BASE_URL in your Vercel environment variables.',
        503
      );
    }

    const uploadDir = path.join(process.cwd(), 'storage', 'uploads');
    try {
      await fs.mkdir(uploadDir, { recursive: true });
      await fs.writeFile(path.join(uploadDir, safeFilename), buffer, { mode: 0o644 });
    } catch {
      return jsonError(
        'Local filesystem is read-only. Configure IMAGEHUB_PROJECT_ID, IMAGEHUB_API_KEY, and IMAGEHUB_BASE_URL for cloud storage.',
        503
      );
    }

    await recordAuditEvent({
      action: 'SITE_IMAGE_UPLOADED',
      actorType: 'ADMIN',
      actorId: auth.session.adminId,
      targetType: 'media',
      targetId: safeFilename,
      ipAddress: ip,
      metadata: { provider: 'local', sizeBytes: buffer.length, ext },
    });

    return NextResponse.json(
      { url: `/api/media/${safeFilename}`, provider: 'local' },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : 'Unexpected upload error.',
      500
    );
  }
}
