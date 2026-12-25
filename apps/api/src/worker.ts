import { setTimeout as sleep } from 'node:timers/promises';
import { pino } from 'pino';
import { loadConfig } from './config.ts';
import { createDb, createPool } from './db/client.ts';
import { processOutbox, refreshSalesStats } from './lib/outbox.ts';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL, name: 'worker' });
const pool = createPool(config.DATABASE_URL, 3);
pool.on('error', (err) => log.error({ err }, 'idle database connection failed'));
const db = createDb(pool);

const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log.info({ signal }, 'shutting down after the current batch');
    stop.abort();
  });
}

/** Repeats a job until shutdown. A failure is logged and tried again on the next turn. */
async function every(name: string, ms: number, job: () => Promise<boolean>): Promise<void> {
  while (!stop.signal.aborted) {
    let more = false;
    try {
      more = await job();
    } catch (err) {
      log.error({ err }, `${name} failed`);
    }
    if (!more) await sleep(ms, undefined, { signal: stop.signal }).catch(() => undefined);
  }
}

log.info('worker started');
await Promise.all([
  every('outbox', config.WORKER_POLL_MS, async () => {
    const count = await processOutbox(db, config.WORKER_STEP_DELAY_MS, (err, messageId) =>
      log.error({ err, messageId }, 'outbox message failed'),
    );
    if (count) log.info({ count }, 'outbox batch processed');
    return count > 0; // a claimed batch may mean more is waiting
  }),
  every('stats refresh', config.STATS_REFRESH_MS, async () => {
    await refreshSalesStats(db);
    return false;
  }),
]);
await db.destroy();
log.info('worker stopped');
