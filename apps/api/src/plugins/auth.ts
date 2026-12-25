import type { ProblemFieldError } from '@shop/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { type Auth, createAuth } from '../auth.ts';
import { DomainError, ForbiddenError, UnauthorizedError } from '../lib/errors.ts';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    auth: Auth;
    requireUser: (request: FastifyRequest) => Promise<void>;
    requireAdmin: (request: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    /** Set by the requireUser and requireAdmin hooks. */
    user: CurrentUser | null;
  }
}

export function currentUser(request: FastifyRequest): CurrentUser {
  if (!request.user) throw new UnauthorizedError();
  return request.user;
}

/** Gives Better Auth's own error codes a form field, so the UI can place them. */
const FIELD_BY_CODE: Record<string, string> = {
  USER_ALREADY_EXISTS: 'email',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'email',
  INVALID_EMAIL: 'email',
  PASSWORD_TOO_SHORT: 'password',
  PASSWORD_TOO_LONG: 'password',
};

const STRICT_PATHS = ['/api/auth/sign-in', '/api/auth/sign-up'];

export default fp(
  async (app) => {
    const auth = createAuth(app.pool, app.config);
    app.decorate('auth', auth);
    app.decorateRequest('user', null);

    const requireUser = async (request: FastifyRequest) => {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
      if (!session) throw new UnauthorizedError();
      const { id, name, email, role } = session.user;
      request.user = { id, name, email, role: role ?? 'user' };
    };
    app.decorate('requireUser', requireUser);
    app.decorate('requireAdmin', async (request: FastifyRequest) => {
      await requireUser(request);
      if (currentUser(request).role !== 'admin') throw new ForbiddenError();
    });

    const isStrict = (request: FastifyRequest) =>
      STRICT_PATHS.some((path) => request.url.startsWith(path));

    app.route({
      method: ['GET', 'POST'],
      url: '/api/auth/*',
      schema: { hide: true },
      config: {
        rateLimit: {
          timeWindow: '1 minute',
          // Guessing passwords is what needs limiting, not reading the session.
          max: (request) => (isStrict(request) ? app.config.AUTH_RATE_LIMIT_PER_MINUTE : 600),
          keyGenerator: (request) =>
            `${isStrict(request) ? 'credentials' : 'session'}:${request.ip}`,
        },
      },
      handler: async (request, reply) => {
        const headers = fromNodeHeaders(request.headers);
        // The body was already parsed and is serialized again below.
        headers.delete('content-length');
        const response = await auth.handler(
          new Request(new URL(request.url, app.config.APP_ORIGIN), {
            method: request.method,
            headers,
            ...(request.body ? { body: JSON.stringify(request.body) } : {}),
          }),
        );

        const cookies = response.headers.getSetCookie();
        if (cookies.length) reply.header('set-cookie', cookies);

        if (response.status >= 400) {
          const body = (await response.json().catch(() => ({}))) as {
            code?: string;
            message?: string;
          };
          const message = body.message ?? 'Authentication failed';
          const field = FIELD_BY_CODE[body.code ?? ''];
          const errors: ProblemFieldError[] | undefined =
            field && body.code ? [{ field, code: body.code, message }] : undefined;
          throw new DomainError(response.status, 'auth', message, errors ? { errors } : {});
        }

        reply.code(response.status);
        response.headers.forEach((value, name) => {
          if (name !== 'set-cookie' && name !== 'content-length') reply.header(name, value);
        });
        return reply.send(Buffer.from(await response.arrayBuffer()));
      },
    });
  },
  { name: 'auth', dependencies: ['db'] },
);
