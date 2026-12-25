import type { Problem, ProblemFieldError } from '@shop/contracts';
import type {
  FastifyError,
  FastifyReply,
  FastifyRequest,
  FastifySchemaValidationError,
} from 'fastify';
import fp from 'fastify-plugin';
import { DomainError, NotFoundError } from '../lib/errors.ts';

const TYPE_BASE = 'https://shop.local/problems/';

/** Ajv's wording is for developers. These rules are the ones people meet in forms. */
function messageFor({ keyword, params, message, ...rest }: FastifySchemaValidationError): string {
  // `verbose` in validation.ts adds the schema that failed.
  const { description } = (rest as { parentSchema?: { description?: string } }).parentSchema ?? {};
  switch (keyword) {
    case 'required':
      return 'is required';
    case 'additionalProperties':
      return 'is not allowed';
    case 'enum':
      return `must be one of: ${(params.allowedValues as string[]).join(', ')}`;
    case 'minLength':
      return `must have at least ${params.limit} characters`;
    case 'maxLength':
      return `must have at most ${params.limit} characters`;
    case 'pattern':
      return description ?? 'has the wrong format';
    case 'type':
      return params.type === 'integer' ? 'must be a whole number' : (message ?? 'is invalid');
    default:
      return message ?? 'is invalid';
  }
}

function toFieldError(error: FastifySchemaValidationError): ProblemFieldError {
  // For "required" and "additionalProperties" the path points at the parent object.
  const child = error.params.missingProperty ?? error.params.additionalProperty;
  const path = error.instancePath.split('/').slice(1);
  if (typeof child === 'string') path.push(child);
  return { field: path.join('.'), code: error.keyword, message: messageFor(error) };
}

function send(reply: FastifyReply, request: FastifyRequest, problem: Omit<Problem, 'requestId'>) {
  return reply
    .code(problem.status)
    .type('application/problem+json')
    .serializer(JSON.stringify)
    .send({ ...problem, requestId: request.id });
}

export default fp(
  async (app) => {
    app.setErrorHandler((error: FastifyError | DomainError, request, reply) => {
      if (error instanceof DomainError) {
        return send(reply, request, {
          type: TYPE_BASE + error.slug,
          title: error.title,
          status: error.status,
          ...(error.message !== error.title && { detail: error.message }),
          ...(error.errors && { errors: error.errors }),
          ...(error.current !== undefined && { current: error.current }),
        });
      }

      if (error.validation) {
        // anyOf reports one error per branch; keep the first message for each field.
        const byField = new Map<string, ProblemFieldError>();
        for (const item of error.validation.map(toFieldError)) {
          if (!byField.has(item.field)) byField.set(item.field, item);
        }
        return send(reply, request, {
          type: `${TYPE_BASE}validation`,
          title: 'Validation failed',
          status: 422,
          errors: [...byField.values()],
        });
      }

      const status = error.statusCode ?? 500;
      if (status < 500) {
        return send(reply, request, { type: `${TYPE_BASE}request`, title: error.message, status });
      }

      // Unknown failure: log everything, tell the client only the request id.
      request.log.error({ err: error }, 'unhandled error');
      return send(reply, request, {
        type: `${TYPE_BASE}internal`,
        title: 'Something went wrong',
        status,
      });
    });

    app.setNotFoundHandler(() => {
      throw new NotFoundError('Route');
    });
  },
  { name: 'errors' },
);
