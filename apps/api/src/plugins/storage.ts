import fp from 'fastify-plugin';
import { createStorage, type Storage } from '../lib/storage.ts';

declare module 'fastify' {
  interface FastifyInstance {
    storage: Storage;
  }
}

export default fp(
  async (app) => {
    const storage = createStorage(app.config);
    app.decorate('storage', storage);
    // Images are not required for the API to work, so storage being down must not block startup.
    app.addHook('onReady', async () => {
      await storage
        .ensureBucket()
        .catch((err) => app.log.error({ err }, 'could not create the storage bucket'));
    });
    app.addHook('onClose', async () => storage.destroy());
  },
  { name: 'storage' },
);
