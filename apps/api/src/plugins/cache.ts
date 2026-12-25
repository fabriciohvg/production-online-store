import fp from 'fastify-plugin';
import { Redis } from 'iovalkey';

export interface Cache {
  /** Cache-aside read: returns the stored value, or loads and stores it. */
  through<T>(
    key: string,
    ttlSeconds: number,
    load: () => Promise<T>,
  ): Promise<{ value: T; hit: boolean }>;
}

declare module 'fastify' {
  interface FastifyInstance {
    cache: Cache;
  }
}

export default fp(
  async (app) => {
    const client = new Redis(app.config.CACHE_URL, {
      // Fail fast: a slow cache is worse than no cache.
      commandTimeout: 500,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    client.on('error', (err) => app.log.warn({ err }, 'cache connection failed'));

    app.decorate('cache', {
      async through(key, ttlSeconds, load) {
        const cached = await client.get(key).catch(() => null);
        if (cached !== null) return { value: JSON.parse(cached), hit: true };
        const value = await load();
        await client.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => undefined);
        return { value, hit: false };
      },
    } satisfies Cache);

    app.addHook('onClose', async () => client.disconnect());
  },
  { name: 'cache' },
);
