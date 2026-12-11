#!/usr/bin/env node
/**
 * Runs the Vitest security suite + idempotent migrate + seed against PostgreSQL.
 * - If DATABASE_URL is set (e.g., Neon or Docker Compose), uses it directly.
 * - Otherwise, boots a temporary local embedded-postgres instance automatically.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 55432;
      srv.close(() => resolve(port));
    });
  });
}

const vitestEntry = path.resolve('node_modules/vitest/vitest.mjs');
const migrateEntry = path.resolve('dist/server/migrate.js');
const seedEntry = path.resolve('dist/server/seed.js');

async function main() {
  let databaseUrl = process.env.DATABASE_URL?.trim();
  let embedded = null;
  let pgDir = null;

  if (!databaseUrl) {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustvault-epg-'));
    const port = await getFreePort();
    embedded = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'postgres',
      password: 'postgres',
      port,
      persistent: false,
      onLog: () => {},
      onError: (err) => console.error('[embedded-postgres]', err),
    });

    console.log(`Starting embedded PostgreSQL on 127.0.0.1:${port}...`);
    await embedded.initialise();
    await embedded.start();
    await embedded.createDatabase('trustvault');
    databaseUrl = `postgres://postgres:postgres@127.0.0.1:${port}/trustvault`;
  }

  try {
    const sharedEnv = {
      ...process.env,
      TEST_PG: 'true',
      DATABASE_URL: databaseUrl,
    };

    const vitestRes = spawnSync(process.execPath, [vitestEntry, 'run'], {
      stdio: 'inherit',
      env: sharedEnv,
    });
    if (vitestRes.error) throw vitestRes.error;
    if ((vitestRes.status ?? 1) !== 0) {
      process.exit(vitestRes.status ?? 1);
    }

    if (fs.existsSync(migrateEntry) && fs.existsSync(seedEntry)) {
      console.log('\nVerifying idempotent migrate (x2) and seed against PostgreSQL...');
      for (const args of [[migrateEntry], [migrateEntry], [seedEntry]]) {
        const res = spawnSync(process.execPath, args, {
          stdio: 'inherit',
          env: sharedEnv,
        });
        if (res.error) throw res.error;
        if ((res.status ?? 1) !== 0) {
          process.exit(res.status ?? 1);
        }
      }
    }
  } finally {
    if (embedded) {
      await Promise.race([
        embedded.stop().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    }
    if (pgDir) {
      try {
        fs.rmSync(pgDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Ignore transient Windows file lock on cleanup
      }
    }
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('PostgreSQL test runner failed:', err);
  process.exit(1);
});
