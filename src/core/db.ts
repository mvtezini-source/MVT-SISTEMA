import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface Migration {
  id: string;
  sql: string;
}

export function createDatabase(dbPath: string = process.env.DB_PATH || './data/erp.sqlite'): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS _module_migrations (
      module_id TEXT NOT NULL,
      migration_id TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (module_id, migration_id)
    );
  `);

  return db;
}

export function runModuleMigrations(db: DatabaseSync, moduleId: string, migrations: Migration[]): void {
  const checkStmt = db.prepare('SELECT 1 FROM _module_migrations WHERE module_id = ? AND migration_id = ?');
  const insertStmt = db.prepare('INSERT INTO _module_migrations (module_id, migration_id) VALUES (?, ?)');

  for (const mig of migrations) {
    const exists = checkStmt.get(moduleId, mig.id);
    if (!exists) {
      withTransaction(db, () => {
        db.exec(mig.sql);
        insertStmt.run(moduleId, mig.id);
      });
    }
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
