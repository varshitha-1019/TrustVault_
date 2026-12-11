import { Pool, types, type PoolClient } from 'pg';
import type { DbAdapter, DbQueryExecutor } from './types.js';

// Parse PostgreSQL INT8 / BIGINT / BIGSERIAL (OID 20) as JS numbers
// so seq, size_bytes, and COUNT(*) behave identically to SQLite.
types.setTypeParser(20, (val: string) => Number(val));

function convertPlaceholders(sql: string): string {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]!;
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }

  return out;
}

function normalizeParams(params: unknown[] = []): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

function makeExecutor(runner: { query: PoolClient['query'] }): DbQueryExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const res = await runner.query(convertPlaceholders(sql), normalizeParams(params));
      return res.rows[0] as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await runner.query(convertPlaceholders(sql), normalizeParams(params));
      return res.rows as T[];
    },
    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = await runner.query(convertPlaceholders(sql), normalizeParams(params));
      return { changes: res.rowCount ?? 0 };
    },
  };
}

export class PostgresAdapter implements DbAdapter {
  public readonly dialect = 'postgres' as const;
  private pool: Pool;
  private exec: DbQueryExecutor;

  constructor(
    private readonly connectionString: string,
    private readonly schema?: string
  ) {
    if (schema && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) {
      throw new Error(`Invalid PostgreSQL schema identifier: ${schema}`);
    }

    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1') ||
      connectionString.includes('sslmode=disable');

    this.pool = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      options: schema ? `-c search_path=${schema},public` : undefined,
    });
    this.exec = makeExecutor(this.pool);
  }

  async init(): Promise<void> {
    if (this.schema) {
      // Ensure isolated schema exists before setting/using search_path objects
      const bootstrap = new Pool({
        connectionString: this.connectionString,
        ssl:
          this.connectionString.includes('localhost') ||
          this.connectionString.includes('127.0.0.1')
            ? false
            : { rejectUnauthorized: false },
      });
      try {
        await bootstrap.query(`CREATE SCHEMA IF NOT EXISTS "${this.schema}"`);
      } finally {
        await bootstrap.end();
      }
    }

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
        email_verified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TEXT NOT NULL
      );

      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'users'
            AND column_name = 'email_verified'
        ) THEN
          ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT TRUE;
          ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT FALSE;
        END IF;
      END $$;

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
        size_bytes BIGINT NOT NULL,
        sha256 TEXT NOT NULL,
        created_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_documents_owner_id ON documents(owner_id);

      CREATE TABLE IF NOT EXISTS document_blobs (
        document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
        data BYTEA NOT NULL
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
      ALTER TABLE document_shares ADD COLUMN IF NOT EXISTS expires_at TEXT;
      CREATE INDEX IF NOT EXISTS idx_shares_doc_grantee ON document_shares(document_id, grantee_user_id);
      CREATE INDEX IF NOT EXISTS idx_shares_grantee ON document_shares(grantee_user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_shares_active_unique
        ON document_shares(document_id, grantee_user_id)
        WHERE revoked_at IS NULL;

      CREATE TABLE IF NOT EXISTS audit_logs (
        seq BIGSERIAL PRIMARY KEY,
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

      CREATE OR REPLACE FUNCTION reject_audit_mutation() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted';
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS prevent_audit_update ON audit_logs;
      CREATE TRIGGER prevent_audit_update
        BEFORE UPDATE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();

      DROP TRIGGER IF EXISTS prevent_audit_delete ON audit_logs;
      CREATE TRIGGER prevent_audit_delete
        BEFORE DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();

      DROP TRIGGER IF EXISTS prevent_audit_truncate ON audit_logs;
      CREATE TRIGGER prevent_audit_truncate
        BEFORE TRUNCATE ON audit_logs
        FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_mutation();
    `);
  }

  get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.exec.get<T>(sql, params);
  }

  all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.exec.all<T>(sql, params);
  }

  run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    return this.exec.run(sql, params);
  }

  async transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize writers on audit chain using a transaction-scoped advisory lock
      await client.query('SELECT pg_advisory_xact_lock(72839104)');
      const txExec = makeExecutor(client);
      const result = await fn(txExec);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async execRaw(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
