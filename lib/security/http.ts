import { NextRequest, NextResponse } from 'next/server';

function sanitizeIp(raw: string): string {
  const trimmed = raw.trim().replace(/^::ffff:/i, '');
  const clean = trimmed.replace(/[^0-9a-fA-F.:]/g, '').slice(0, 64);
  return clean || '127.0.0.1';
}

export function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return sanitizeIp(realIp);
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return sanitizeIp(first);
  }
  return '127.0.0.1';
}

export function getUserAgent(req: NextRequest): string {
  return (req.headers.get('user-agent') || '').slice(0, 256);
}

export function isSameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!origin) {
    // Allow non-browser API clients only when sec-fetch-site is absent and no origin header is forged.
    const fetchSite = req.headers.get('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return false;
    }
    return true;
  }
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

export type JsonParseResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

export async function parseJsonBody<T = unknown>(
  req: NextRequest,
  maxBytes = 32 * 1024
): Promise<JsonParseResult<T>> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request payload is too large.' },
          { status: 413 }
        ),
      };
    }
  }

  let rawText: string;
  try {
    const reader = req.body?.getReader();
    if (!reader) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request body is required.' },
          { status: 400 }
        ),
      };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return {
            ok: false,
            response: NextResponse.json(
              { error: 'Request payload is too large.' },
              { status: 413 }
            ),
          };
        }
        chunks.push(value);
      }
    }
    rawText = Buffer.concat(chunks).toString('utf8');
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Unable to read request body.' },
        { status: 400 }
      ),
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'JSON request body cannot be empty.' },
        { status: 400 }
      ),
    };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request body must be a JSON object.' },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Malformed JSON payload.' },
        { status: 400 }
      ),
    };
  }
}

export function sanitizePlainText(input: string, maxLength = 500): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function jsonError(
  message: string,
  status = 400,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: extraHeaders }
  );
}
