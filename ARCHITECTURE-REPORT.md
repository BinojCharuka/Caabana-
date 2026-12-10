# Caabana booking system — Phase 0 architecture report

Inspection date: 10 December 2026

## Existing application

- Next.js 16.4.3 App Router, React 19.3.1, TypeScript 5.9.3.
- `app/page.tsx` is a client-side one-page marketing site. Its booking form downloads a text enquiry; it does not store or transmit bookings.
- `next.config.ts` no longer sets `output: 'export'`, so the app can host protected routes and server-side Route Handlers. Security headers are configured in Next.js.
- The inspected `app/` tree contains only the public page and style/layout files. No API routes, database layer, schema, migrations, authentication/session system, admin dashboard, booking calendar, or payment workflow were found.
- `package.json` has no Postgres driver, ORM, session/authentication, or schema-validation packages.
- `.env.local` and `.env.example` exist; `.env*` is ignored by Git. `DATABASE_URL` is populated with a pooled URL; `DATABASE_URL_UNPOOLED` was corrected locally to the corresponding direct hostname. Neither value is included in this report.
- No secret was copied into this report. The database password pasted into chat and a review comment must be treated as exposed and rotated before production use. The current credential was used only for read-only inspection.

## Neon and existing data

- The previously supplied connection host is a Neon pooled endpoint, appropriate for short application queries. Schema migration tools require a separate direct/unpooled connection.
- Read-only queries over both pooled and direct connections reached database `neondb` on PostgreSQL 18.7. The public schema contains 0 tables. The connection user is `neondb_owner`; a least-privilege application role has not yet been provisioned. No schema writes have been made.
- Do not apply migrations to an uninspected production branch. Prepare a migration on an isolated Neon branch, verify it, and apply only after the schema and data impact are understood.

## Security and deployment findings

- A server-capable Next.js deployment is required; the current static export cannot host the requested backend.
- Database secrets must remain server-side and must never use `NEXT_PUBLIC_` variables.
- Bank account details, WhatsApp number, deposit policy, operating rules, and confirmed prices are not configured. Keep these values unset/configurable rather than inventing live business data.
- Existing enquiry behavior is not a booking confirmation. The production system must preserve that distinction.

## Proposed phases

1. **Security foundation:** remove static export; add Drizzle schema/migrations, pooled runtime and direct migration URLs, environment validation, and security headers. Inspect Neon read-only before preparing schema changes.
2. **Single-admin authentication:** Argon2id password setup, secure server sessions, login throttling, origin/CSRF defense, and no public registration.
3. **Booking core:** validated requests, date-range availability, expiring holds, and concurrency-safe confirmations.
4. **Admin operations:** protected dashboard, booking calendar, payment verification, audit trail, configurable property settings, and reports.
5. **Customer flow:** bank instructions, WhatsApp hand-off, and protected booking tracking.
6. **Security review:** automated validation and authorization tests, concurrency checks, and deployment readiness review.

## Phase 0 completion

The existing code and required architectural changes are documented. The schema was empty at inspection, and no database writes have been made. Rotate the exposed credential and provision a least-privilege application role before production use.

## Phase 1 progress — 10 December 2026

- Removed the static-export blocker and retained the existing marketing site.
- Added Drizzle, Neon serverless, Zod, and Argon2 dependencies; runtime and migration connection variables are separated. `.env.example` contains placeholders only.
- Added initial schema and a follow-up migration for single-admin constraints, hashed session storage, login-attempt tracking, date/amount checks, and GiST exclusion constraints for overlapping confirmed reservations and holds.
- Production environment validation now requires both database URLs, a 32-character session secret, and an HTTPS application origin.
- TypeScript typecheck passed after the schema/environment changes.
- The follow-up migration is generated locally but has not been applied or tested on a Neon branch. The current local connection still authenticates as `neondb_owner`; least-privilege runtime access remains outstanding. The previously pasted database credential should be rotated.
- Security limitation: the current runtime client uses Neon HTTP and does not yet provide the interactive transaction path needed by critical booking confirmation; switch that path to a transaction-capable driver before Phase 4.
