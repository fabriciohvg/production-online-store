import fp from 'fastify-plugin';
import type pg from 'pg';
import { createDb, createPool, type Db } from '../db/client.ts';

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    pool: pg.Pool;
  }
}

export default fp(
  async (app) => {
    const pool = createPool(app.config.DATABASE_URL, app.config.DATABASE_POOL_SIZE);
    // Without a listener, an idle connection dropped by the server would crash the process.
    pool.on('error', (err) => app.log.error({ err }, 'idle database connection failed'));
    const db = createDb(pool);
    app.decorate('pool', pool);
    app.decorate('db', db);
    app.addHook('onClose', async () => {
      await db.destroy();
    });
  },
  { name: 'db' },
);
