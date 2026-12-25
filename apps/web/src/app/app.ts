import { httpResource } from '@angular/common/http';
import { Component, inject, isDevMode } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from './core/auth';
import { CartStore } from './core/cart-store';
import { Debug } from './core/debug';
import { Session } from './core/session';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="site-header">
      <div class="row spread">
        <a class="brand" routerLink="/">Fieldstock</a>
        <nav class="row" aria-label="Main">
          @if (session.isAdmin()) {
            <a routerLink="/admin/products" routerLinkActive="active">Products</a>
            <a routerLink="/admin/dashboard" routerLinkActive="active">Sales</a>
          }
          @if (session.user(); as user) {
            <a routerLink="/orders" routerLinkActive="active">Orders</a>
            <a routerLink="/cart" routerLinkActive="active">Cart ({{ cart.count() }})</a>
            <button type="button" class="plain" (click)="signOut()">Sign out {{ user.name }}</button>
          } @else {
            <a routerLink="/login" routerLinkActive="active">Sign in</a>
            <a routerLink="/register" routerLinkActive="active">Create account</a>
          }
        </nav>
      </div>
    </header>

    <main class="page"><router-outlet /></main>

    <footer class="site-footer">
      <div class="row spread">
        <span>API: {{ health.hasValue() ? health.value().status : health.isLoading() ? 'checking' : 'unreachable' }}</span>
        @if (dev) {
          <span class="row">
            Simulate
            <label class="row">delay
              <select class="auto" (change)="debug.delayMs.set(+$any($event.target).value)">
                <option value="0">none</option><option value="1500">1.5 s</option><option value="5000">5 s</option>
              </select>
            </label>
            <label class="row">failure
              <select class="auto" (change)="debug.failWith.set(+$any($event.target).value)">
                <option value="0">none</option><option value="500">500</option><option value="503">503</option>
              </select>
            </label>
          </span>
        }
      </div>
    </footer>
  `,
})
export class App {
  protected readonly session = inject(Session);
  protected readonly cart = inject(CartStore);
  protected readonly debug = inject(Debug);
  protected readonly dev = isDevMode();
  protected readonly health = httpResource<{ status: string }>(() => '/api/health');
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected async signOut() {
    await this.auth.signOut();
    await this.router.navigate(['/']);
  }
}
