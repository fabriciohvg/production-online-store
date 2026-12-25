import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Order } from '@shop/contracts';
import { firstValueFrom } from 'rxjs';
import { CartStore } from '../../core/cart-store';
import { ApiError, messageOf } from '../../core/problem';
import { MoneyPipe } from '../../ui/money.pipe';

const STORAGE_KEY = 'checkout-attempt';

/**
 * One key per cart version, kept across reloads. If the answer to an order gets lost, trying
 * again sends the same key and the server returns the first order. A changed cart gets a new key.
 */
function idempotencyKeyFor(cartVersion: number): string {
  const [version, key] = (sessionStorage.getItem(STORAGE_KEY) ?? '').split(':');
  if (version === String(cartVersion) && key) return key;
  const fresh = crypto.randomUUID();
  sessionStorage.setItem(STORAGE_KEY, `${cartVersion}:${fresh}`);
  return fresh;
}

@Component({
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="stack medium">
      <h1>Checkout</h1>
      @if (error(); as message) { <p class="notice error" role="alert">{{ message }}</p> }
      @if (store.cart().items.length) {
        <ul class="lines card">
          @for (item of store.cart().items; track item.productId) {
            <li>
              <span class="grow">{{ item.name }} <span class="muted">× {{ item.quantity }}</span>
                @if (soldOut().includes(item.productId)) { <span class="error-text"><br />Not enough stock</span> }
              </span>
              <span class="price">{{ item.priceCents * item.quantity | money }}</span>
            </li>
          }
          <li><strong class="grow">Total</strong><strong class="price">{{ store.cart().totalCents | money }}</strong></li>
        </ul>
        <p class="muted small">Payment is simulated. No card is needed.</p>
        <div class="row">
          <button type="button" class="primary" [disabled]="placing() || store.saving()" (click)="placeOrder()">
            {{ placing() ? 'Placing order' : 'Place order' }}
          </button>
          <a routerLink="/cart">Edit cart</a>
        </div>
      } @else if (!store.loading()) {
        <p>Your cart is empty. <a routerLink="/">Browse products</a> or <a routerLink="/orders">see your orders</a>.</p>
      }
    </div>
  `,
})
export class Checkout {
  protected readonly store = inject(CartStore);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly placing = signal(false);
  protected readonly error = signal('');
  protected readonly soldOut = signal<string[]>([]);

  protected async placeOrder() {
    this.placing.set(true);
    this.error.set('');
    this.soldOut.set([]);
    try {
      const order = await firstValueFrom(
        this.http.post<Order>('/api/orders', null, {
          headers: { 'Idempotency-Key': idempotencyKeyFor(this.store.cart().version) },
        }),
      );
      sessionStorage.removeItem(STORAGE_KEY);
      await this.router.navigate(['/orders', order.id]);
      void this.store.load();
    } catch (error) {
      this.error.set(messageOf(error));
      if (error instanceof ApiError && error.status === 409) {
        this.soldOut.set(error.fieldErrors.map((e) => e.field));
        void this.store.load();
      }
    } finally {
      this.placing.set(false);
    }
  }
}
