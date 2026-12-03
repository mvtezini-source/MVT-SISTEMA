import { Pool, PoolClient } from 'pg';
import { Migration } from './db';

export function createPgPool(connectionString: string = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/mvt_sistema'): Pool {
  return new Pool({ connectionString });
}

export function translateSqlToPostgres(sql: string): string {
  return sql
    .replace(/INTEGER PRIMARY KEY AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY')
    .replace(/datetime\('now'\)/gi, 'NOW()')
    .replace(/\bREAL\b/gi, 'DOUBLE PRECISION');
}

export async function runPgModuleMigrations(pool: Pool, moduleId: string, migrations: Migration[]): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _module_migrations (
      module_id TEXT NOT NULL,
      migration_id TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (module_id, migration_id)
    );
  `);

  for (const mig of migrations) {
    const check = await pool.query(
      'SELECT 1 FROM _module_migrations WHERE module_id = $1 AND migration_id = $2',
      [moduleId, mig.id]
    );
    if (check.rowCount === 0) {
      await withPgTransaction(pool, async (client) => {
        await client.query(translateSqlToPostgres(mig.sql));
        await client.query(
          'INSERT INTO _module_migrations (module_id, migration_id) VALUES ($1, $2)',
          [moduleId, mig.id]
        );
      });
    }
  }
}

export async function withPgTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
