import type { ProblemFieldError } from '@shop/contracts';

/** Expected failures. The error handler turns them into problem details. */
export class DomainError extends Error {
  readonly status: number;
  readonly slug: string;
  readonly title: string;
  readonly errors: ProblemFieldError[] | undefined;
  readonly current: unknown;

  constructor(
    status: number,
    slug: string,
    title: string,
    options: { detail?: string; errors?: ProblemFieldError[]; current?: unknown } = {},
  ) {
    super(options.detail ?? title);
    this.name = new.target.name;
    this.status = status;
    this.slug = slug;
    this.title = title;
    this.errors = options.errors;
    this.current = options.current;
  }
}

export class NotFoundError extends DomainError {
  constructor(what: string) {
    super(404, 'not-found', `${what} not found`);
  }
}

export class UnauthorizedError extends DomainError {
  constructor() {
    super(401, 'unauthorized', 'Sign in to continue');
  }
}

export class ForbiddenError extends DomainError {
  constructor() {
    super(403, 'forbidden', 'You do not have access to this resource');
  }
}

export class ConflictError extends DomainError {
  constructor(
    slug: string,
    title: string,
    options: { detail?: string; errors?: ProblemFieldError[]; current?: unknown } = {},
  ) {
    super(409, slug, title, options);
  }
}

export class ValidationError extends DomainError {
  constructor(errors: ProblemFieldError[]) {
    super(422, 'validation', 'Validation failed', { errors });
  }
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const e = error as { code?: string; constraint?: string } | null;
  return e?.code === '23505' && e.constraint === constraint;
}
