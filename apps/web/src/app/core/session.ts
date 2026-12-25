import { computed, Service, signal } from '@angular/core';

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

/** Who is signed in. Has no HTTP dependency, so the interceptor can use it as well. */
@Service()
export class Session {
  readonly user = signal<User | null>(null);
  readonly isAdmin = computed(() => this.user()?.role === 'admin');
}
