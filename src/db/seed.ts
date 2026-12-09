import 'dotenv/config';
import { ensureDatabaseReady } from './index.ts';
import { ensureDemoDataSeeded } from '../server/services/seedService.ts';

async function main() {
  await ensureDatabaseReady();
  const result = await ensureDemoDataSeeded();
  console.log(`Database seed complete (seeded=${String(result.seeded)}).`);
  if (global._postgresPool) {
    await global._postgresPool.end();
  }
}

main().catch((err) => {
  console.error('Database seed failed:', err);
  process.exit(1);
});
