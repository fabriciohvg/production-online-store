import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Category, ProductDetail, ProductList, ProductListQuery } from '@shop/contracts';
import Type from 'typebox';
import { listCategories } from './repository.ts';
import { getProduct, listProducts } from './service.ts';

const catalogRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.get(
    '/api/categories',
    { schema: { tags: ['catalog'], response: { 200: Type.Array(Category) } } },
    async () => listCategories(app.db),
  );

  app.get(
    '/api/products',
    {
      schema: { tags: ['catalog'], querystring: ProductListQuery, response: { 200: ProductList } },
    },
    async (request) => listProducts(app.db, app.storage, request.query),
  );

  app.get(
    '/api/products/:slug',
    {
      schema: {
        tags: ['catalog'],
        params: Type.Object({ slug: Type.String() }),
        response: { 200: ProductDetail },
      },
    },
    async (request) => getProduct(app.db, app.storage, request.params.slug),
  );
};
export default catalogRoutes;
