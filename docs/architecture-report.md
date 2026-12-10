# Caabana (Kabana) — Phase 0 Inspection & Architecture Report

**Date:** 2026-12-10  
**Scope:** PART A / PHASE 0 — Existing Project Inspection & Target Architecture (Pre-Implementation)

---

## 1. Existing Project Inspection

### 1.1 Frontend & Design System
- **Framework & Libraries (`package.json`):**
  - `next`: `16.4.3` (App Router, Turbopack)
  - `react` / `react-dom`: `19.3.1`
  - `typescript`: `5.9.3` (`strict: true` in `tsconfig.json`)
  - `lucide-react`: `0.468.0`
- **Routes & Pages:**
  - `app/layout.tsx`: Root layout (`lang="en"`, loads global stylesheets in order).
  - `app/page.tsx`: Single `'use client'` landing page implementing:
    - Session-once skippable arrival intro (`.arrival-intro`).
    - Sticky floating navbar (`.navbar`) with links (`The cabins`, `The experience`, `Little moments`) and CTA (`Plan your escape`).
    - Full-screen hero slideshow (`slides` for `Bliss` & `Escape`, 4 images, 3500 ms interval, 500 ms `scene-rise` transition, pause/play & numeric controls).
    - Expandable hero availability card (`.availability-expandable`) allowing cabin (`Bliss`/`Escape`), arrival date, and stay type (`night`/`day`) selection; currently sets local preview state (`"Live availability needs host confirmation."`).
    - Packages section (`#packages`) with `Day retreat` (`10 am – 5 pm`) / `Overnight` (`2 pm – 11 am`) segmented control and cabin cards (`Bliss`: LKR 12,500 day / 22,500 night; `Escape`: LKR 15,500 day / 28,500 night).
    - Experience (`#experience`) and Moments (`#moments`) sections.
    - Booking enquiry section (`#booking`) which currently generates and downloads a local `.txt` file (`caabana-enquiry.txt`).
    - Footer with copyright and studio credit.
- **Design System & Stylesheets:**
  - `app/globals.css`, `app/glass.css`, `app/motion.css`, `app/polish.css`
  - Tokens: `--ink: #24332f`, `--mist: #e7ece8`, `--primary: #36594b`, `--sky: #5f8c78`, `--accent: #E3FF3B`, `--white: #fff`, frosted glass tokens (`--glass-light`, `--glass-dark`, `--glass-edge`, `--glass-shadow`).
- **Existing Verification Scripts:**
  - `scripts/check-motion.mjs` and `scripts/check-availability.mjs` (CDP headless browser checks).

### 1.2 Backend, API, Auth & Database (Current State)
- **Backend / API Routes:** None.
- **Static Export Configuration (`next.config.ts`, `.openai/hosting.json`):**
  - `next.config.ts` currently sets `output: 'export'` and `images: { unoptimized: true }`.
  - `.openai/hosting.json` points to static directory `out`.
- **Authentication:** None.
- **ORM / DB Access Layer:** None installed (`pg`, `@neondatabase/serverless`, `drizzle-orm`, `zod`, `argon2`, `otplib` are not yet installed).
- **Environment Files:** None present (`.env*` is already ignored in `.gitignore`).

### 1.3 Existing Neon PostgreSQL Inspection
- **Project:** `caabana` (`id: plain-credit-34691718`, AWS `aws-us-east-2`, PostgreSQL 18).
- **Branches:** Single default branch `production` (`id: br-shiny-heart-bd8gqcrl`, primary).
- **Database & Roles:** `neondb` owned by `neondb_owner`.
- **Tables:** None (`[]`).

---

## 2. Architecture Findings & Constraints

1. **Critical Architectural Requirement (`output: 'export'` vs. Server-Side Security):**
   - With `output: 'export'`, Next.js cannot execute API Route Handlers, Server Actions, server-side `DATABASE_URL` connections, Argon2id hashing, HttpOnly cookie sessions, or CSP/security headers.
   - **Resolution:** Remove `output: 'export'` from `next.config.ts` (keep `images: { unoptimized: true }`) so the app runs as a full-stack Next.js App Router server application. Existing public `/` UI, glassmorphism, animations, and verification scripts remain fully preserved.
2. **Existing Security Finding (`next@16.4.3`):**
   - `npm run build` reported a known security vulnerability on `next@16.4.3` recommending an upgrade before production deployment.
3. **Database Privilege & Branch Separation:**
   - Create a separate `development` Neon branch (parent: `production`) for local development and automated testing so production data is isolated.
   - Create a dedicated least-privilege Postgres role (`caabana_app`) for runtime queries, separate from `neondb_owner` (used strictly for schema migrations).
   - Restrict `caabana_app` permissions on append-only tables (`payments`, `audit_logs`) to `SELECT, INSERT` (revoking `UPDATE`/`DELETE` at the PostgreSQL role level).
4. **Day Retreat + Overnight Interval Modeling:**
   - Existing site supports two cabins (`Bliss`, `Escape`) and two stay types:
     - **Overnight** (`2 pm – 11 am`): multi-night `[check_in, check_out)` where `check_out > check_in`. Checkout date `D` frees the cabin at `11:00`, allowing a new Overnight check-in at `14:00` on date `D` (`[check_in, check_out)` half-open daterange overlap).
     - **Day retreat** (`10 am – 5 pm` on a single date `D`): overlaps with afternoon Overnight check-in (`14:00`) and morning Overnight checkout (`11:00`), so a Day retreat on `D` occupies `[D, D + 1 day)` in date terms unless explicitly configured otherwise in Admin Settings. Using PostgreSQL `daterange(check_in, effective_check_out, '[)')` + a `btree_gist` `EXCLUDE USING gist` constraint on `(cabin_id WITH =, occupied_dates WITH &&)` for `CONFIRMED` bookings (and active non-expired holds) guarantees zero concurrent double-bookings at the database level!

---

## 3. Target System Architecture

### 3.1 Stack Additions (Minimal, Compatible)
- **Database driver & query layer:** `@neondatabase/serverless` + `pg` (with SSL/TLS enforced and pooling) + `drizzle-orm` (type-safe parameterized queries) + `drizzle-kit` (migrations via `neondb_owner`).
- **Validation:** `zod` for strict server-side schema validation on all API/form payloads.
- **Password & MFA:** `@node-rs/argon2` (Argon2id) + Node `crypto` (AES-256-GCM encryption for TOTP secrets, SHA-256 for session/recovery tokens, HMAC/CSPRNG) + `otplib` / RFC 6238 TOTP + `qrcode` (SVG/data URL enrollment).
- **Testing:** `vitest` (or Node built-in `node:test` + `tsx`) for unit, integration, concurrency, and security test suites.

### 3.2 Database Schema (Neon PostgreSQL)
1. `admins` — Single-admin enforced (`singleton_key BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton_key = TRUE)` or unique partial index), `id`, `username`, `password_hash` (Argon2id), `role` (`'ADMIN'`), `is_active`, `mfa_enabled`, `mfa_secret_encrypted`, `recovery_codes_hashes`, `failed_attempts`, `locked_until`, `password_changed_at`, `last_login_at`, `created_at`, `updated_at`.
2. `admin_sessions` — `id`, `admin_id`, `token_hash` (SHA-256 of opaque random token), `csrf_secret`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`, `created_at`.
3. `login_attempts` — Rate-limit and progressive lockout tracking (`identifier`, `ip_address`, `succeeded`, `created_at`).
4. `cabins` — `id`, `slug` (`bliss`, `escape`), `name`, `tagline`, `description`, `day_price_lkr`, `night_price_lkr`, `max_guests`, `is_active`, `updated_at`.
5. `app_settings` — Singleton settings row: bank details (`bank_name`, `account_holder`, `account_number`, `branch`), `whatsapp_number`, `check_in_time`, `check_out_time`, `day_start_time`, `day_end_time`, `default_deposit_percent`, `hold_expiration_minutes`, `booking_instructions`, `booking_restrictions`, `updated_at`.
6. `bookings` — `id` (UUID), `booking_reference` (`KBN-YYYY-NNNNN` + non-sequential `lookup_token` / phone verification), `cabin_id`, `stay_type` (`'day' | 'overnight'`), `check_in` (`DATE`), `check_out` (`DATE`), `effective_end_date` (`DATE`, `check_out` for overnight, `check_in + 1` for day retreat), `nights` (`INTEGER`), `customer_name`, `customer_phone`, `customer_phone_normalized`, `customer_email`, `guests_count`, `special_requests`, `total_amount_lkr`, `required_deposit_lkr`, `verified_paid_lkr`, `booking_status` (`'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'`), `payment_status` (`'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED'`), `hold_expires_at`, `confirmed_at`, `cancelled_at`, `internal_notes`, `created_at`, `updated_at`.
   - PostgreSQL `EXCLUDE USING gist (cabin_id WITH =, daterange(check_in, effective_end_date, '[)') WITH &&) WHERE (booking_status = 'CONFIRMED')` to guarantee no confirmed overlap at DB level.
7. `booking_holds` / hold enforcement — Active pending holds (`booking_status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()`) checked inside `SERIALIZABLE` / row-locked (`FOR UPDATE`) availability & confirmation transactions, with automatic expiration cleanup.
8. `payments` — Immutable payment ledger: `id`, `booking_id`, `amount_lkr` (`> 0`), `payment_date`, `method` (`'BANK_DEPOSIT' | 'CASH' | 'BANK_TRANSFER'`), `reference_note`, `internal_note`, `recorded_by_admin_id`, `created_at`. (Trigger / role privilege blocks `UPDATE` and `DELETE`).
9. `audit_logs` — Immutable audit trail: `id`, `action`, `actor_type`, `actor_id`, `target_type`, `target_id`, `ip_address`, `metadata` (JSONB, sanitized), `created_at`. (Trigger / role privilege blocks `UPDATE` and `DELETE`).

### 3.3 Route Map
- **Public:**
  - `/` — Existing Caabana landing page enhanced with live availability check (`POST /api/availability`) and real booking submission (`POST /api/bookings`) returning `KBN-YYYY-XXXXX`, bank deposit details, and WhatsApp receipt button; plus `Track My Booking` link in footer.
  - `/track` — Customer booking tracking page (`POST /api/bookings/track` verifying `booking_reference` + `phone_number`).
- **Admin:**
  - `/admin/login` — Minimalist Caabana-styled login + TOTP MFA + secure password recovery.
  - `/admin/dashboard` — Live metrics, upcoming bookings, pending requests, payment activity, quick calendar overview & revenue chart.
  - `/admin/calendar` — Monthly, Weekly, Daily internal calendar views, manual booking creation, hold/confirmed separation, conflict-safe confirmation.
  - `/admin/bookings` & `/admin/bookings/[id]` — Booking list, filtering, manual deposit override, payment verification ledger, confirm/cancel transactions.
  - `/admin/reports` — Daily, monthly, yearly revenue (verified payments only), confirmed booking value, outstanding balances.
  - `/admin/settings` — Bank details, WhatsApp number, cabin pricing, check-in/out times, hold expiration, booking instructions, admin password & TOTP MFA setup.

### 3.4 Security Controls Summary
- **Headers & CSP:** `Content-Security-Policy` (`frame-ancestors 'none'`, strict `script-src`/`connect-src`/`img-src`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security` (production).
- **CSRF & Cookies:** `HttpOnly`, `SameSite=Lax`, `Secure` (prod) session cookie + double-submit / session-bound CSRF token header (`X-CSRF-Token`) + `Origin` verification on all state-changing `POST`/`PATCH`/`DELETE` routes.
- **Rate Limiting & Body Caps:** Per-IP + per-account rate limiting on `/api/admin/login`, `/api/bookings`, and `/api/bookings/track`; strict JSON payload size limit and `zod` allowlisted validation.

---

## 4. Phase 0 Completion Checklist

- **Implemented features:** None (Phase 0 inspection only).
- **Modified / Created files:** [docs/architecture-report.md](file:///Users/charu/Documents/My%20Designs/Caabana/docs/architecture-report.md).
- **Database migrations:** None yet.
- **Tests executed:** Verified project structure, `next.config.ts`, `.openai/hosting.json`, and inspected Neon project `plain-credit-34691718` (`caabana`).
- **Security findings:**
  1. `next@16.4.3` has a known security advisory flagged by `next build` (recommend upgrading Next.js in Phase 1).
  2. Current `output: 'export'` blocks server-side secrets/auth; must transition to Next.js server runtime.
  3. Neon project currently has only a `production` branch and `neondb_owner` role; `development` branch and least-privilege `caabana_app` role are required before writing application code.
- **Outstanding issues:** Awaiting confirmation to proceed to Phase 1 (including removing `output: 'export'` and optionally upgrading `next`).
