import { randomUUID } from 'node:crypto';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { sql } from 'kysely';
import type { Config } from './config.ts';
import adminRoutes from './modules/admin/routes.ts';
import cartRoutes from './modules/cart/routes.ts';
import catalogRoutes from './modules/catalog/routes.ts';
import orderRoutes from './modules/orders/routes.ts';
import reviewRoutes from './modules/reviews/routes.ts';
import uploadRoutes from './modules/uploads/routes.ts';
import auth from './plugins/auth.ts';
import cache from './plugins/cache.ts';
import chaos from './plugins/chaos.ts';
import db from './plugins/db.ts';
import errors from './plugins/errors.ts';
import orderEvents from './plugins/order-events.ts';
import storage from './plugins/storage.ts';
import validation from './plugins/validation.ts';

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
  }
}

export async function buildApp(config: Config, options: FastifyServerOptions = {}) {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.cookie', 'req.headers.authorization'],
      ...(config.NODE_ENV === 'development' && {
        transport: { target: 'pino-pretty', options: { ignore: 'pid,hostname' } },
      }),
    },
    genReqId: () => `req-${randomUUID().slice(0, 8)}`,
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 100 * 1024, // images go straight to storage, so JSON is all we receive
    ...options,
  }).withTypeProvider<TypeBoxTypeProvider>();

  app.decorate('config', config);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  await app.register(errors);
  await app.register(validation);
  await app.register(helmet, { contentSecurityPolicy: false }); // the proxy sets CSP for the pages
  await app.register(rateLimit, { global: false });
  if (config.NODE_ENV === 'development') await app.register(chaos);
  if (config.NODE_ENV !== 'production') {
    await app.register(swagger, { openapi: { info: { title: 'Shop API', version: '1.0.0' } } });
    await app.register(swaggerUi, { routePrefix: '/api/docs' });
  }

  await app.register(db);
  await app.register(storage);
  await app.register(cache);
  await app.register(orderEvents);
  await app.register(auth);

  // Liveness: the process answers. Also under /api so the web app can reach it.
  for (const url of ['/health', '/api/health']) {
    app.get(url, { logLevel: 'warn', schema: { hide: true } }, async () => ({ status: 'ok' }));
  }
  // Readiness: it can serve traffic, which needs the database.
  app.get('/ready', { logLevel: 'warn', schema: { hide: true } }, async (request, reply) => {
    try {
      await sql`select 1`.execute(app.db);
      return { status: 'ready' };
    } catch (err) {
      request.log.error({ err }, 'not ready');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  await app.register(catalogRoutes);
  await app.register(reviewRoutes);
  await app.register(cartRoutes);
  await app.register(orderRoutes);
  await app.register(uploadRoutes);
  await app.register(adminRoutes);
  return app;
}
