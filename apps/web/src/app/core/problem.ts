import type { HttpErrorResponse } from '@angular/common/http';
import type { Problem, ProblemFieldError } from '@shop/contracts';

/** What every failed API call becomes. Components never see HttpErrorResponse. */
export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.title);
    this.name = 'ApiError';
  }

  get status(): number {
    return this.problem.status;
  }

  get fieldErrors(): ProblemFieldError[] {
    return this.problem.errors ?? [];
  }
}

export function toApiError(error: HttpErrorResponse): ApiError {
  const body = error.error as Partial<Problem> | null;
  if (body && typeof body === 'object' && typeof body.title === 'string') {
    return new ApiError(body as Problem);
  }
  return new ApiError({
    type: 'about:blank',
    title:
      error.status === 0
        ? 'Could not reach the server. Check your connection.'
        : 'The server did not answer as expected.',
    status: error.status,
    requestId: '',
  });
}

export function messageOf(error: unknown): string {
  if (error instanceof ApiError) {
    return error.problem.detail && error.status !== 500 ? error.problem.detail : error.message;
  }
  return 'Something went wrong. Please try again.';
}
