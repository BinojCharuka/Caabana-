import { config as loadEnv } from 'dotenv';
import { Pool } from 'pg';
import { hashPassword } from '../lib/security/password';
import { DEFAULT_SITE_CONTENT } from '../lib/booking/site-content';

loadEnv({ path: '.env.local' });
loadEnv();

async function seed() {
  const connectionString =
    process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL must be set');
  }

  const url = new URL(connectionString);
  url.searchParams.set('sslmode', 'verify-full');

  const pool = new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    max: 1,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO cabins (slug, name, tagline, description, day_price_lkr, night_price_lkr, max_guests)
       VALUES
         ($1, $2, $3, $4, $5, $6, $7),
         ($8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (slug) DO NOTHING`,
      [
        'bliss',
        'Bliss',
        'A little room. A whole lot of quiet.',
        'For unhurried mornings and a little time together. Your own wooden hideaway, wrapped in green.',
        12500,
        22500,
        2,
        'escape',
        'Escape',
        'Go a little further from ordinary.',
        'Make room for a slower kind of day. A secluded A-frame, warm wooden interiors and nothing on your agenda.',
        15500,
        28500,
        2,
      ]
    );

    await client.query(
      `INSERT INTO app_settings (
         singleton_guard,
         bank_name,
         account_holder,
         account_number,
         bank_branch,
         whatsapp_number,
         check_in_time,
         check_out_time,
         day_start_time,
         day_end_time,
         default_deposit_percent,
         hold_expiration_minutes,
         allow_same_day_turnaround,
         booking_restrictions,
         booking_instructions
       ) VALUES (
         TRUE, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
       )
       ON CONFLICT (singleton_guard) DO NOTHING`,
      [
        'Commercial Bank of Ceylon',
        'Caabana Retreats (Pvt) Ltd',
        '8001234567',
        'Colombo Fort Branch',
        '94770000000',
        '14:00',
        '11:00',
        '10:00',
        '17:00',
        50,
        180,
        true,
        'Maximum 2 guests per cabin. Valid NIC or Passport is required upon arrival.',
        'Transfer the required deposit amount to the bank account shown using your booking reference as the payment remark, then send your transfer receipt via WhatsApp for verification.',
      ]
    );

    await client.query(
      `INSERT INTO site_content (singleton_guard, content)
       VALUES (TRUE, $1::jsonb)
       ON CONFLICT (singleton_guard) DO NOTHING`,
      [JSON.stringify(DEFAULT_SITE_CONTENT)]
    );

    const existingAdmin = await client.query<{ id: string }>(
      'SELECT id FROM admins LIMIT 1'
    );

    if (existingAdmin.rows.length === 0) {
      const username = (process.env.ADMIN_BOOTSTRAP_USERNAME || 'admin')
        .trim()
        .toLowerCase();
      const rawPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
      if (!rawPassword || rawPassword.length < 12) {
        throw new Error(
          'ADMIN_BOOTSTRAP_PASSWORD (at least 12 characters) is required when seeding initial admin.'
        );
      }

      const passwordHash = await hashPassword(rawPassword);
      const adminRes = await client.query<{ id: string }>(
        `INSERT INTO admins (singleton_guard, username, password_hash, role, is_active)
         VALUES (TRUE, $1, $2, 'ADMIN', TRUE)
         RETURNING id`,
        [username, passwordHash]
      );

      await client.query(
        `INSERT INTO audit_logs (action, actor_type, actor_id, target_type, target_id, metadata)
         VALUES ('ADMIN_BOOTSTRAP', 'SYSTEM', 'seed', 'admin', $1, $2::jsonb)`,
        [adminRes.rows[0].id, JSON.stringify({ username })]
      );
      console.log(`[seed] Created initial single admin (${username})`);
    } else {
      console.log('[seed] Admin already exists; skipping admin creation.');
    }

    await client.query('COMMIT');
    console.log('[seed] Cabins and default settings verified.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
