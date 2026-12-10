import tls from 'node:tls';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { getServerEnv } from '@/lib/env';

if (typeof window !== 'undefined') {
  throw new Error('lib/db/pool must never be imported in client-side code.');
}

const globalForPg = globalThis as unknown as {
  caabanaPool?: Pool;
};

function createPool(): Pool {
  const { DATABASE_URL } = getServerEnv();
  // Strip channel_binding if needed for compatibility while strictly verifying TLS certs.
  const url = new URL(DATABASE_URL);
  url.searchParams.set('sslmode', 'verify-full');

  return new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
}

export function getPool(): Pool {
  if (!globalForPg.caabanaPool) {
    globalForPg.caabanaPool = createPool();
  }
  return globalForPg.caabanaPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: readonly unknown[] = []
): Promise<QueryResult<T>> {
  return getPool().query<T>(sql, params as unknown[]);
}

export type IsolationLevel = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  options: { isolationLevel?: IsolationLevel } = {}
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    if (options.isolationLevel) {
      await client.query(`SET TRANSACTION ISOLATION LEVEL ${options.isolationLevel}`);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failure so original error propagates.
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  ssl: boolean;
  tlsProtocol: string | null;
  currentUser: string;
}> {
  const client = await getPool().connect();
  try {
    const res = await client.query<{ current_user: string }>('SELECT current_user');
    const stream = (client as unknown as { connection?: { stream?: unknown } }).connection
      ?.stream;
    const isTls = stream instanceof tls.TLSSocket && stream.authorized === true;
    const protocol =
      stream instanceof tls.TLSSocket ? (stream.getProtocol() ?? null) : null;
    return {
      ok: Boolean(res.rows[0]),
      ssl: isTls,
      tlsProtocol: protocol,
      currentUser: res.rows[0]?.current_user ?? 'unknown',
    };
  } finally {
    client.release();
  }
}
