import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { CreateOrderHeaders, Order, OrderPage, PageQuery, Problem, Uuid } from '@shop/contracts';
import Type from 'typebox';
import { currentUser } from '../../plugins/auth.ts';
import { streamOrderEvents } from './events.ts';
import { checkout, getOrder, listOrders } from './service.ts';

const params = Type.Object({ id: Uuid });

const orderRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook('onRequest', app.requireUser);

  // An open stream would keep the server from closing, so end them first.
  const openStreams = new Set<() => void>();
  app.addHook('preClose', async () => {
    for (const close of [...openStreams]) close();
  });

  app.post(
    '/api/orders',
    {
      config: {
        rateLimit: {
          max: app.config.CHECKOUT_RATE_LIMIT_PER_MINUTE,
          timeWindow: '1 minute',
          // Runs after requireUser, so each customer has their own budget.
          hook: 'preHandler',
          keyGenerator: (request) => `checkout:${currentUser(request).id}`,
        },
      },
      schema: {
        tags: ['orders'],
        headers: CreateOrderHeaders,
        response: { 200: Order, 201: Order, 409: Problem },
      },
    },
    async (request, reply) => {
      const user = currentUser(request);
      const { orderId, replayed } = await checkout(
        app.db,
        user.id,
        request.headers['idempotency-key'],
      );
      const order = await getOrder(app.db, user.id, orderId);
      if (replayed) return reply.header('idempotent-replayed', 'true').code(200).send(order);
      return reply.code(201).send(order);
    },
  );

  app.get(
    '/api/orders',
    { schema: { tags: ['orders'], querystring: PageQuery, response: { 200: OrderPage } } },
    async (request) => listOrders(app.db, currentUser(request).id, request.query),
  );

  app.get(
    '/api/orders/:id',
    { schema: { tags: ['orders'], params, response: { 200: Order } } },
    async (request) => getOrder(app.db, currentUser(request).id, request.params.id),
  );

  app.get(
    '/api/orders/:id/events',
    {
      schema: {
        tags: ['orders'],
        params,
        description: 'Server-Sent Events: one `status` event per change',
      },
    },
    async (request, reply) => {
      await getOrder(app.db, currentUser(request).id, request.params.id); // 404 unless it is theirs
      streamOrderEvents(app, request, reply, request.params.id, openStreams);
    },
  );
};
export default orderRoutes;
