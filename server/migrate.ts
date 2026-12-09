import { loadConfig, validateProductionConfig } from './config.js';
import { createDatabase } from './db/index.js';
import { seedAdminIfConfigured } from './app.js';

async function main() {
  const config = loadConfig();
  validateProductionConfig(config);

  const db = await createDatabase(config);
  await seedAdminIfConfigured(db, config);
  await db.close();
  console.log(`TrustVault migrations complete (${db.dialect}).`);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
