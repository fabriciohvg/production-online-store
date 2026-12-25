import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CartItem } from '@shop/contracts';
import { CartStore } from '../../core/cart-store';
import { MoneyPipe } from '../../ui/money.pipe';

@Component({
  imports: [RouterLink, MoneyPipe],
  template: `
    <div class="stack medium">
      <h1>Cart</h1>
      <div aria-live="polite">
        @if (store.message(); as message) { <p class="notice error">{{ message }}</p> }
      </div>
      @if (store.cart().items.length) {
        <ul class="lines card">
          @for (item of store.cart().items; track item.productId) {
            <li>
              <img class="thumb" [src]="item.imageUrl ?? ''" alt="" />
              <span class="grow">
                <a [routerLink]="['/products', item.slug]">{{ item.name }}</a><br />
                <span class="small muted">{{ item.priceCents | money }} each</span>
                @if (item.quantity > item.stock) { <span class="error-text">Only {{ item.stock }} in stock</span> }
              </span>
              <input class="quantity" type="number" min="1" max="99" [value]="item.quantity"
                [attr.aria-label]="'Quantity of ' + item.name" (change)="change(item, $any($event.target))" />
              <span class="price num" style="min-width: 6rem">{{ item.priceCents * item.quantity | money }}</span>
              <button type="button" class="plain danger" (click)="store.setQuantity(item, 0)"
                [attr.aria-label]="'Remove ' + item.name">Remove</button>
            </li>
          }
        </ul>
        <div class="row spread">
          <strong>Total <span class="price">{{ store.cart().totalCents | money }}</span></strong>
          <a class="button primary" routerLink="/checkout">Go to checkout</a>
        </div>
      } @else if (store.loading()) {
        <div class="skeleton" aria-label="Loading cart"></div>
      } @else {
        <p>Your cart is empty. <a routerLink="/">Browse products</a></p>
      }
    </div>
  `,
})
export class CartPage {
  protected readonly store = inject(CartStore);

  protected async change(item: CartItem, field: HTMLInputElement) {
    const quantity = Math.min(99, Math.max(1, Math.trunc(Number(field.value)) || 1));
    await this.store.setQuantity(item, quantity);
    // After a rollback the bound value may be the one it had before, which writes nothing.
    const saved = this.store.cart().items.find((i) => i.productId === item.productId);
    if (saved) field.value = String(saved.quantity);
  }
}
