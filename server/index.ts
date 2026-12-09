import { loadConfig, validateProductionConfig } from './config.js';
import { createDatabase } from './db/index.js';
import { createApp, seedAdminIfConfigured } from './app.js';

async function main() {
  const config = loadConfig();
  validateProductionConfig(config);

  const db = await createDatabase(config);
  await seedAdminIfConfigured(db, config);

  const app = createApp(db, config);
  const server = app.listen(config.port, () => {
    console.log(`TrustVault listening on http://localhost:${config.port} (${db.dialect})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Failed to start TrustVault:', err);
  process.exit(1);
});
