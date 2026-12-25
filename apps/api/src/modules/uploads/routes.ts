import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { PresignedUpload, PresignUpload } from '@shop/contracts';
import { presignImageUpload } from './service.ts';

const uploadRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.post(
    '/api/admin/uploads/presign',
    {
      onRequest: app.requireAdmin,
      schema: { tags: ['admin'], body: PresignUpload, response: { 200: PresignedUpload } },
    },
    async (request) => presignImageUpload(app.storage, request.body),
  );
};
export default uploadRoutes;
