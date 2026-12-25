import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session, type User } from './session';

@Service()
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  /** Runs once before the first route, so guards can answer without waiting. */
  async restore(): Promise<void> {
    try {
      const result = await firstValueFrom(
        this.http.get<{ user: User } | null>('/api/auth/get-session'),
      );
      this.session.user.set(result?.user ?? null);
    } catch {
      this.session.user.set(null);
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/sign-in/email', { email, password }));
    await this.restore();
  }

  async register(name: string, email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/sign-up/email', { name, email, password }));
    await this.restore();
  }

  async signOut(): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/sign-out', {}));
    this.session.user.set(null);
  }
}
