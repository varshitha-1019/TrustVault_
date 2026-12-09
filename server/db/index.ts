import path from 'node:path';
import type { AppConfig } from '../config.js';
import { PostgresAdapter } from './postgres.js';
import { SqliteAdapter } from './sqlite.js';
import type { DbAdapter } from './types.js';

export async function createDatabase(
  config: Pick<AppConfig, 'dataDir' | 'databaseUrl' | 'isProduction'>,
  sqliteOverridePath?: string
): Promise<DbAdapter> {
  if (config.isProduction && !config.databaseUrl) {
    throw new Error(
      'DATABASE_URL is required in production (SQLite is disabled when NODE_ENV=production).'
    );
  }

  const adapter = config.databaseUrl
    ? new PostgresAdapter(config.databaseUrl)
    : new SqliteAdapter(sqliteOverridePath ?? path.join(config.dataDir, 'trustvault.db'));

  await adapter.init();
  return adapter;
}
