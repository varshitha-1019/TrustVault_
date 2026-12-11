import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { DbAdapter, DbQueryExecutor } from './types.js';

function toSqlParams(params: unknown[] = []): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (p instanceof Buffer) return new Uint8Array(p);
    return p as SQLInputValue;
  });
}

export class SqliteAdapter implements DbAdapter {
  public readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;
  private txTail: Promise<void> = Promise.resolve();

  constructor(private readonly dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
        email_verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_otps (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_sent_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_email_otps_user_id ON email_otps(user_id);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        created_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_documents_owner_id ON documents(owner_id);

      CREATE TABLE IF NOT EXISTS document_blobs (
        document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
        data BLOB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_shares (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id),
        grantee_user_id TEXT NOT NULL REFERENCES users(id),
        permission TEXT NOT NULL CHECK (permission IN ('view', 'download')),
        share_token TEXT NOT NULL UNIQUE,
        granted_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_shares_doc_grantee ON document_shares(document_id, grantee_user_id);
      CREATE INDEX IF NOT EXISTS idx_shares_grantee ON document_shares(grantee_user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_shares_active_unique
        ON document_shares(document_id, grantee_user_id)
        WHERE revoked_at IS NULL;

      CREATE TABLE IF NOT EXISTS audit_logs (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        occurred_at TEXT NOT NULL,
        actor_user_id TEXT,
        actor_email TEXT NOT NULL,
        action TEXT NOT NULL,
        document_id TEXT,
        document_title TEXT,
        target_user_id TEXT,
        target_email TEXT,
        permission TEXT,
        metadata_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_doc_id ON audit_logs(document_id);
      CREATE INDEX IF NOT EXISTS idx_audit_actor_id ON audit_logs(actor_user_id);

      CREATE TRIGGER IF NOT EXISTS prevent_audit_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be modified');
      END;

      CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be deleted');
      END;
    `);

    const userColumns = await this.all<{ name: string }>('PRAGMA table_info(users)');
    if (!userColumns.some((col) => col.name === 'email_verified')) {
      this.db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1');
    }

    const shareColumns = await this.all<{ name: string }>('PRAGMA table_info(document_shares)');
    if (!shareColumns.some((col) => col.name === 'expires_at')) {
      this.db.exec('ALTER TABLE document_shares ADD COLUMN expires_at TEXT');
    }
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...toSqlParams(params));
    return row as T | undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...toSqlParams(params));
    return rows as T[];
  }

  async run(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number; lastInsertRowid?: number | bigint }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...toSqlParams(params));
    return {
      changes: Number(res.changes),
      lastInsertRowid: res.lastInsertRowid,
    };
  }

  async transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
    // Serialize async callers in-process on this single SQLite connection,
    // while BEGIN IMMEDIATE protects against multi-connection writers.
    let release!: () => void;
    const prev = this.txTail;
    this.txTail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await prev;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure if already rolled back
      }
      throw err;
    } finally {
      release();
    }
  }

  /**
   * Test-only helper to run DDL/DML directly (e.g., dropping trigger to simulate DB tampering).
   */
  execRaw(sql: string): void {
    this.db.exec(sql);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
