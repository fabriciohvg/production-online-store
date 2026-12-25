import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import {
  AdminProduct,
  AdminProductPage,
  AdminProductQuery,
  CreateProduct,
  SalesQuery,
  SalesStats,
  UpdateProduct,
  Uuid,
} from '@shop/contracts';
import Type from 'typebox';
import {
  createProduct,
  deleteProduct,
  getProduct,
  getSalesStats,
  listProducts,
  updateProduct,
} from './service.ts';

const tags = ['admin'];
const params = Type.Object({ id: Uuid });

const adminRoutes: FastifyPluginAsyncTypebox = async (app) => {
  // onRequest runs before the body is validated, so outsiders learn nothing about the schema.
  app.addHook('onRequest', app.requireAdmin);

  app.get(
    '/api/admin/products',
    { schema: { tags, querystring: AdminProductQuery, response: { 200: AdminProductPage } } },
    async (request) => listProducts(app.db, app.storage, request.query),
  );
  app.get(
    '/api/admin/products/:id',
    { schema: { tags, params, response: { 200: AdminProduct } } },
    async (request) => getProduct(app.db, app.storage, request.params.id),
  );
  app.post(
    '/api/admin/products',
    { schema: { tags, body: CreateProduct, response: { 201: AdminProduct } } },
    async (request, reply) =>
      reply.code(201).send(await createProduct(app.db, app.storage, request.body)),
  );
  app.patch(
    '/api/admin/products/:id',
    { schema: { tags, params, body: UpdateProduct, response: { 200: AdminProduct } } },
    async (request) => updateProduct(app.db, app.storage, request.params.id, request.body),
  );
  app.delete(
    '/api/admin/products/:id',
    { schema: { tags, params, response: { 204: Type.Null() } } },
    async (request, reply) => {
      await deleteProduct(app.db, request.params.id);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/api/admin/stats/sales',
    { schema: { tags, querystring: SalesQuery, response: { 200: SalesStats } } },
    async (request, reply) => {
      const { stats, hit } = await getSalesStats(
        app.db,
        app.cache,
        app.config.STATS_CACHE_TTL_SECONDS,
        request.query,
      );
      return reply.header('x-cache', hit ? 'HIT' : 'MISS').send(stats);
    },
  );
};
export default adminRoutes;
