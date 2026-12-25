import { inject } from '@angular/core';
import { type CanMatchFn, Router } from '@angular/router';
import { Session } from './session';

// These only decide what to show. The API checks every request on its own.

export const signedIn: CanMatchFn = (_route, segments) => {
  if (inject(Session).user()) return true;
  const returnUrl = `/${segments.map((s) => s.path).join('/')}`;
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl } });
};

export const adminOnly: CanMatchFn = (route, segments) => {
  const allowed = signedIn(route, segments, undefined as never);
  if (allowed !== true) return allowed;
  return inject(Session).isAdmin() || inject(Router).createUrlTree(['/forbidden']);
};
