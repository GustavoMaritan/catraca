import { createApp } from './app';
import { config } from './config';
import { pool, waitForDb } from './db';
import { migrate } from './migrate';
import { startWorker, stopWorker } from './purchases/worker';
import { seed } from './seed';

async function main() {
  await waitForDb();
  const applied = await migrate();
  if (applied.length) console.log('migrações aplicadas:', applied.join(', '));
  await seed();
  startWorker();

  const server = createApp().listen(config.port, () => {
    console.log(`catraca ouvindo na porta ${config.port}`);
  });

  const stop = () => {
    server.close(() => stopWorker().then(() => pool.end()).finally(() => process.exit(0)));
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
