import { config as loadEnv } from 'dotenv';
import { query } from '../lib/db/pool';
import { randomToken, sha256Hex } from '../lib/security/crypto';
import { recordAuditEvent } from '../lib/audit';

loadEnv({ path: '.env.local' });
loadEnv();

async function main() {
  const adminRes = await query<{ id: string; username: string }>(
    'SELECT id, username FROM admins LIMIT 1'
  );
  if (adminRes.rows.length === 0) {
    throw new Error('No admin account exists. Run npm run db:seed first.');
  }
  const admin = adminRes.rows[0];
  const rawToken = randomToken(24);
  const tokenHash = sha256Hex(rawToken);

  await query(
    `UPDATE password_reset_tokens SET used_at = NOW() WHERE admin_id = $1 AND used_at IS NULL`,
    [admin.id]
  );
  await query(
    `INSERT INTO password_reset_tokens (admin_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '20 minutes')`,
    [admin.id, tokenHash]
  );

  await recordAuditEvent({
    action: 'ADMIN_RESET_TOKEN_ISSUED',
    actorType: 'SYSTEM',
    actorId: 'cli',
    targetType: 'admin',
    targetId: admin.id,
    metadata: { username: admin.username, expiresInMinutes: 20 },
  });

  console.log('Single-use admin password recovery token (valid 20 minutes):');
  console.log(rawToken);
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to issue reset token:', err instanceof Error ? err.message : err);
  process.exit(1);
});
