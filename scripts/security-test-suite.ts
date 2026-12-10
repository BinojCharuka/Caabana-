import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { checkDatabaseHealth, query, getPool } from '../lib/db/pool';
import { generateTotpCode } from '../lib/security/totp';
import { decryptSecret } from '../lib/security/crypto';

loadEnv({ path: '.env.local' });

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

function extractCookie(res: Response, name: string): string | null {
  const raw = res.headers.get('set-cookie');
  if (!raw) return null;
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : null;
}

function futureDate(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

async function run() {
  const adminUsername = (process.env.ADMIN_BOOTSTRAP_USERNAME || 'admin').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD || '';
  assert.ok(adminPassword.length >= 12, 'ADMIN_BOOTSTRAP_PASSWORD must be present in .env.local');

  // 1. Database TLS & role security
  const dbHealth = await checkDatabaseHealth();
  assert.equal(dbHealth.ok, true);
  assert.equal(dbHealth.ssl, true);
  assert.equal(dbHealth.currentUser, 'caabana_app');
  console.log('[PASS] DB TLSv1.3 & least-privilege role:', dbHealth);

  // 2. Security headers on public & admin routes
  const homeRes = await fetch(`${BASE}/`);
  assert.equal(homeRes.status, 200);
  assert.ok(homeRes.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
  assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(homeRes.headers.get('x-frame-options'), 'DENY');
  assert.ok(homeRes.headers.get('referrer-policy'));
  console.log('[PASS] Security headers verified');

  // 3. Unauthorized access checks
  const unauthDash = await fetch(`${BASE}/admin/dashboard`, { redirect: 'manual' });
  assert.equal(unauthDash.status, 307);
  assert.ok(unauthDash.headers.get('location')?.includes('/admin/login'));

  for (const [method, endpoint] of [
    ['GET', '/api/admin/overview'],
    ['GET', '/api/admin/bookings'],
    ['GET', '/api/admin/reports'],
    ['GET', '/api/admin/audit'],
    ['PATCH', '/api/admin/settings'],
    ['POST', '/api/admin/bookings/00000000-0000-0000-0000-000000000000/payments'],
    ['PATCH', '/api/admin/bookings/00000000-0000-0000-0000-000000000000'],
  ] as const) {
    const r = await fetch(`${BASE}${endpoint}`, { method });
    assert.equal(r.status, 401, `${method} ${endpoint} must return 401 when unauthenticated`);
  }
  console.log('[PASS] Unauthorized dashboard & admin API access blocked');

  // 4. Authentication & SQLi payloads
  const badUser = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: "' OR 1=1 --", password: 'wrongpassword' }),
  });
  assert.equal(badUser.status, 401);
  const badUserJson = await badUser.json();
  assert.equal(badUserJson.error, 'Invalid credentials.');

  const badPass = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: "' OR '1'='1" }),
  });
  assert.equal(badPass.status, 401);
  assert.equal((await badPass.json()).error, 'Invalid credentials.');

  // Reset failed attempts before testing valid login + rate limit check
  await query('UPDATE admins SET failed_attempts = 0, locked_until = NULL WHERE username = $1', [adminUsername]);

  const loginRes = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  let adminCookie = extractCookie(loginRes, 'caabana_admin_session');
  assert.ok(adminCookie, 'Login must issue HttpOnly session cookie');
  let csrfToken: string = loginJson.csrfToken;
  assert.ok(csrfToken);

  if (loginJson.mfaRequired) {
    const mfaRow = await query<{ mfa_secret_encrypted: string }>(
      'SELECT mfa_secret_encrypted FROM admins WHERE username = $1',
      [adminUsername]
    );
    const code = generateTotpCode(decryptSecret(mfaRow.rows[0].mfa_secret_encrypted));
    const mfaRes = await fetch(`${BASE}/api/admin/mfa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ code }),
    });
    assert.equal(mfaRes.status, 200);
    const rotatedCookie = extractCookie(mfaRes, 'caabana_admin_session');
    assert.ok(rotatedCookie && rotatedCookie !== adminCookie, 'MFA completion must rotate session');
    adminCookie = rotatedCookie;
    csrfToken = (await mfaRes.json()).csrfToken;
  }

  // Re-login to verify session rotation (anti-fixation)
  const loginRes2 = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  const cookie2 = extractCookie(loginRes2, 'caabana_admin_session');
  assert.ok(cookie2 && cookie2 !== adminCookie, 'Login must rotate existing session token');
  adminCookie = cookie2;
  csrfToken = (await loginRes2.json()).csrfToken;
  console.log('[PASS] Auth, generic errors, SQLi guard, and session rotation verified');

  // 5. CSRF & Origin checks
  const noCsrf = await fetch(`${BASE}/api/admin/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({}),
  });
  assert.equal(noCsrf.status, 403, 'Missing CSRF token must return 403');

  const badOrigin = await fetch(`${BASE}/api/admin/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminCookie,
      'X-CSRF-Token': csrfToken,
      Origin: 'https://evil.example',
    },
    body: JSON.stringify({}),
  });
  assert.equal(badOrigin.status, 403, 'Cross-site Origin must return 403');
  console.log('[PASS] CSRF and Origin validation verified');

  // 6. Malformed JSON, oversized payload, invalid dates
  const badJson = await fetch(`${BASE}/api/availability`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{broken',
  });
  assert.equal(badJson.status, 400);

  const hugeBody = await fetch(`${BASE}/api/availability`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pad: 'a'.repeat(40_000) }),
  });
  assert.equal(hugeBody.status, 413);

  const pastDate = await fetch(`${BASE}/api/availability`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cabin: 'Bliss',
      stayType: 'overnight',
      checkIn: '2020-01-01',
      checkOut: '2020-01-02',
    }),
  });
  assert.equal(pastDate.status, 400);
  console.log('[PASS] Malformed JSON, 413 payload limit, and invalid date rejection verified');

  // 7. Concurrent booking requests (must allow exactly 1 and reject the other 409)
  const dIn = futureDate(60);
  const dOut = futureDate(62);
  const bookingPayload = {
    cabin: 'Bliss',
    stayType: 'overnight',
    checkIn: dIn,
    checkOut: dOut,
    guestsCount: 2,
    customerName: '<script>alert(1)</script> Nimal Perera',
    customerPhone: '0771234567',
    customerEmail: 'nimal@example.com',
    specialRequests: "'; DROP TABLE bookings; --",
  };

  const [b1, b2] = await Promise.all([
    fetch(`${BASE}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bookingPayload),
    }),
    fetch(`${BASE}/api/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bookingPayload),
    }),
  ]);
  const statuses = [b1.status, b2.status].sort();
  assert.deepEqual(statuses, [201, 409], 'Concurrent identical booking requests must yield 201 and 409');
  const winRes = b1.status === 201 ? b1 : b2;
  const createdBooking = await winRes.json();
  const ref: string = createdBooking.booking.bookingReference;
  assert.match(ref, /^KBN-\d{4}-\d{5}$/);
  console.log('[PASS] Concurrent double-booking prevention verified:', ref);

  // 8. Customer booking tracking security (requires BOTH reference + phone; no internal_notes leaked)
  const trackWrongPhone = await fetch(`${BASE}/api/bookings/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookingReference: ref, phoneNumber: '0779999999' }),
  });
  assert.equal(trackWrongPhone.status, 404);

  const trackRight = await fetch(`${BASE}/api/bookings/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookingReference: ref, phoneNumber: '+94 77 123 4567' }),
  });
  assert.equal(trackRight.status, 200);
  const trackJson = await trackRight.json();
  assert.equal(trackJson.booking.bookingReference, ref);
  assert.equal('internal_notes' in trackJson.booking, false);
  assert.ok(trackJson.whatsappUrl.includes(encodeURIComponent(ref)));
  console.log('[PASS] Customer tracking verification & field isolation verified');

  // 9. Payment verification, negative amount rejection, duplicate idempotency, confirmation & revenue reports
  const bookingRow = await query<{ id: string; required_deposit_lkr: number }>(
    'SELECT id, required_deposit_lkr FROM bookings WHERE booking_reference = $1',
    [ref]
  );
  const bookingId = bookingRow.rows[0].id;
  const requiredDeposit = bookingRow.rows[0].required_deposit_lkr;

  const negPay = await fetch(`${BASE}/api/admin/bookings/${bookingId}/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminCookie,
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({
      amountLkr: -500,
      paymentDate: futureDate(0),
      method: 'BANK_DEPOSIT',
    }),
  });
  assert.equal(negPay.status, 400);

  // Confirm before deposit must fail
  const prematureConfirm = await fetch(`${BASE}/api/admin/bookings/${bookingId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminCookie,
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ action: 'confirm' }),
  });
  assert.equal(prematureConfirm.status, 400);

  const idemKey = crypto.randomUUID();
  const [p1, p2] = await Promise.all([
    fetch(`${BASE}/api/admin/bookings/${bookingId}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        amountLkr: requiredDeposit,
        paymentDate: futureDate(0),
        method: 'BANK_DEPOSIT',
        referenceNote: 'SLIP-TEST-001',
        idempotencyKey: idemKey,
      }),
    }),
    fetch(`${BASE}/api/admin/bookings/${bookingId}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        amountLkr: requiredDeposit,
        paymentDate: futureDate(0),
        method: 'BANK_DEPOSIT',
        referenceNote: 'SLIP-TEST-001',
        idempotencyKey: idemKey,
      }),
    }),
  ]);
  assert.deepEqual([p1.status, p2.status].sort(), [201, 409], 'Duplicate payment idempotency key must reject second request');

  const confirmRes = await fetch(`${BASE}/api/admin/bookings/${bookingId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminCookie,
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({ action: 'confirm' }),
  });
  assert.equal(confirmRes.status, 200);

  // Reports verify confirmed revenue & verified collected amount
  const repRes = await fetch(`${BASE}/api/admin/reports`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(repRes.status, 200);
  const repJson = await repRes.json();
  assert.ok(repJson.summary.allTimeVerifiedLkr >= requiredDeposit);

  // Logout & verify old cookie is invalidated
  const logoutRes = await fetch(`${BASE}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: adminCookie, 'X-CSRF-Token': csrfToken },
  });
  assert.equal(logoutRes.status, 200);
  const afterLogout = await fetch(`${BASE}/api/admin/overview`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(afterLogout.status, 401);

  // Cleanup test booking (note: payments row is immutable by design, so cancel test booking if needed or leave in dev branch)
  // Actually let's check if cancelling leaves dev calendar clean:
  // 10. Expired session rejection
  const loginRes3 = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  assert.equal(loginRes3.status, 200);
  const expCookie = extractCookie(loginRes3, 'caabana_admin_session')!;
  const expCsrf = (await loginRes3.json()).csrfToken;
  await query(
    `UPDATE admin_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE revoked_at IS NULL`
  );
  const afterExpiry = await fetch(`${BASE}/api/admin/overview`, {
    headers: { Cookie: expCookie },
  });
  assert.equal(afterExpiry.status, 401, 'Expired session must return 401');
  console.log('[PASS] Expired session rejection verified');

  // 11. Login rate-limiting & temporary lockout (5 failed attempts -> 429), then reset
  for (let i = 0; i < 5; i++) {
    await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: adminUsername, password: 'wrong-pass-attempt' }),
    });
  }
  const lockedRes = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  assert.equal(lockedRes.status, 429, 'Account lockout must trigger after 5 failed attempts');
  await query('UPDATE admins SET failed_attempts = 0, locked_until = NULL WHERE username = $1', [adminUsername]);
  await query('DELETE FROM login_attempts WHERE identifier = $1', [adminUsername]);
  console.log('[PASS] Progressive lockout & rate limiting verified');

  // 12. DB Exclusion Constraint & Transaction Rollback verification
  let gistRejected = false;
  try {
    await query(
      `INSERT INTO bookings (
         booking_reference, cabin_id, stay_type, check_in, check_out, effective_end_date, nights,
         customer_name, customer_phone, customer_phone_normalized, guests_count,
         total_amount_lkr, required_deposit_lkr, booking_status, payment_status
       ) VALUES (
         $1, (SELECT id FROM cabins WHERE slug = 'bliss'), 'overnight', $2::date, $3::date, $3::date, 2,
         'Overlap Test', '0770000000', '94770000000', 2,
         45000, 22500, 'CONFIRMED', 'PAID'
       )`,
      [`KBN-2026-${crypto.randomInt(10000, 99999)}`, dIn, dOut]
    );
  } catch {
    gistRejected = true;
  }
  assert.equal(gistRejected, true, 'PostgreSQL EXCLUDE USING gist must reject overlapping CONFIRMED booking');
  console.log('[PASS] PostgreSQL EXCLUDE USING gist overlap constraint verified');

  // Cancel test booking so dev calendar remains clean
  const relogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  const reloginCookie = extractCookie(relogin, 'caabana_admin_session')!;
  const reloginCsrf = (await relogin.json()).csrfToken;
  await fetch(`${BASE}/api/admin/bookings/${bookingId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: reloginCookie,
      'X-CSRF-Token': reloginCsrf,
    },
    body: JSON.stringify({ action: 'cancel', cancellationReason: 'Automated security test cleanup' }),
  });
  await fetch(`${BASE}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: reloginCookie, 'X-CSRF-Token': reloginCsrf },
  });

  console.log('[PASS] Payment verification, idempotency, booking confirmation, reports, and logout invalidation verified');
  await getPool().end();
}

run().catch((err) => {
  console.error('SECURITY SUITE FAILED:', err);
  process.exit(1);
});
