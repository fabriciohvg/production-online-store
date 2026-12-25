import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { CreateReview, Review, ReviewPage, ReviewQuery, Uuid } from '@shop/contracts';
import Type from 'typebox';
import { currentUser } from '../../plugins/auth.ts';
import { createReview, listReviews } from './service.ts';

const params = Type.Object({ id: Uuid });

const reviewRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.get(
    '/api/products/:id/reviews',
    {
      schema: {
        tags: ['reviews'],
        params,
        querystring: ReviewQuery,
        response: { 200: ReviewPage },
      },
    },
    async (request) => listReviews(app.db, request.params.id, request.query),
  );

  app.post(
    '/api/products/:id/reviews',
    {
      onRequest: app.requireUser,
      schema: { tags: ['reviews'], params, body: CreateReview, response: { 201: Review } },
    },
    async (request, reply) => {
      const review = await createReview(
        app.db,
        currentUser(request),
        request.params.id,
        request.body,
      );
      return reply.code(201).send(review);
    },
  );
};
export default reviewRoutes;
