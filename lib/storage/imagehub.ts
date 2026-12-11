import crypto from 'node:crypto';
import { getServerEnv } from '@/lib/env';

if (typeof window !== 'undefined') {
  throw new Error('lib/storage/imagehub must never be imported in client-side code.');
}

export function isImageHubConfigured(): boolean {
  const env = getServerEnv();
  const key = env.IMAGEHUB_API_KEY?.trim() || '';
  const baseUrl = env.IMAGEHUB_BASE_URL?.trim() || '';
  if (!baseUrl || !key) return false;
  if (key === 'ih_live_your_secret_key') return false;
  return key.startsWith('ih_live_') && /^https?:\/\//i.test(baseUrl);
}

export async function uploadToImageHubStorage(params: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  idempotencyKey?: string;
}): Promise<{ url: string; fileId: string }> {
  const env = getServerEnv();
  const baseUrl = (env.IMAGEHUB_BASE_URL || '').replace(/\/+$/, '');
  const apiKey = env.IMAGEHUB_API_KEY || '';
  const projectId = env.IMAGEHUB_PROJECT_ID || '';

  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.buffer)], {
    type: params.mimeType,
  });
  form.append('file', blob, params.filename);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'x-idempotency-key': params.idempotencyKey || crypto.randomUUID(),
  };
  if (projectId) {
    headers['x-project-id'] = projectId;
  }

  const res = await fetch(`${baseUrl}/api/v1/storage/upload`, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(20_000),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    file?: { id?: string; url?: string };
  };

  if (!res.ok || !payload.file?.url) {
    throw new Error(
      payload.error || `ImageHub storage upload failed (${res.status}).`
    );
  }

  return {
    url: payload.file.url,
    fileId: payload.file.id || '',
  };
}
