import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, isDevMode, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Debug } from './debug';
import { toApiError } from './problem';
import { Session } from './session';

export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(Session);
  const router = inject(Router);
  const debug = inject(Debug);

  // Uploads go to the storage server, which must not receive our extra headers.
  const isApi = request.url.startsWith('/api/');
  const outgoing =
    isApi && isDevMode()
      ? request.clone({ setHeaders: untracked(() => debug.headers()) })
      : request;

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
      const signedIn = untracked(session.user) !== null;
      if (isApi && error.status === 401 && signedIn && !request.url.startsWith('/api/auth/')) {
        session.user.set(null);
        void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => toApiError(error));
    }),
  );
};
