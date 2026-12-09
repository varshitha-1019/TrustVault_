import path from 'node:path';
import type { AppConfig } from '../config.js';
import { PostgresAdapter } from './postgres.js';
import { SqliteAdapter } from './sqlite.js';
import type { DbAdapter } from './types.js';

export async function createDatabase(
  config: Pick<AppConfig, 'dataDir' | 'databaseUrl'>,
  sqliteOverridePath?: string
): Promise<DbAdapter> {
  const adapter = config.databaseUrl
    ? new PostgresAdapter(config.databaseUrl)
    : new SqliteAdapter(sqliteOverridePath ?? path.join(config.dataDir, 'trustvault.db'));

  await adapter.init();
  return adapter;
}
