#!/usr/bin/env node
/**
 * Runs the Vitest security suite against PostgreSQL.
 * Uses DATABASE_URL if set, otherwise defaults to docker-compose Postgres 16.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const databaseUrl =
  process.env.DATABASE_URL?.trim() || 'postgres://postgres:postgres@localhost:5432/trustvault';
const vitestEntry = path.resolve('node_modules/vitest/vitest.mjs');

const result = spawnSync(process.execPath, [vitestEntry, 'run'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    TEST_PG: 'true',
    DATABASE_URL: databaseUrl,
  },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
