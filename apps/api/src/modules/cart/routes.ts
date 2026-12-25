import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Cart, DeleteCartItemQuery, Problem, PutCartItem, Uuid } from '@shop/contracts';
import Type from 'typebox';
import { currentUser } from '../../plugins/auth.ts';
import { getCart, removeCartItem, setCartItem } from './service.ts';

const params = Type.Object({ productId: Uuid });

const cartRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook('onRequest', app.requireUser);

  app.get('/api/cart', { schema: { tags: ['cart'], response: { 200: Cart } } }, async (request) =>
    getCart(app.db, app.storage, currentUser(request).id),
  );

  app.put(
    '/api/cart/items/:productId',
    {
      schema: { tags: ['cart'], params, body: PutCartItem, response: { 200: Cart, 409: Problem } },
    },
    async (request) =>
      setCartItem(
        app.db,
        app.storage,
        currentUser(request).id,
        request.params.productId,
        request.body,
      ),
  );

  app.delete(
    '/api/cart/items/:productId',
    {
      schema: {
        tags: ['cart'],
        params,
        querystring: DeleteCartItemQuery,
        response: { 200: Cart, 409: Problem },
      },
    },
    async (request) =>
      removeCartItem(
        app.db,
        app.storage,
        currentUser(request).id,
        request.params.productId,
        request.query.expectedVersion,
      ),
  );
};
export default cartRoutes;
