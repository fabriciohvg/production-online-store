import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import type { ProductDetail } from '@shop/contracts';
import { CartStore } from '../../core/cart-store';
import { Session } from '../../core/session';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Stars } from '../../ui/stars';
import { Reviews } from './reviews';

@Component({
  imports: [RouterLink, MoneyPipe, Stars, LoadError, Reviews],
  template: `
    @if (product.hasValue()) {
      @let p = product.value();
      <div class="stack loose">
        <div class="sidebar-layout" style="--sidebar: minmax(0, 1fr)">
          <img class="picture card" style="padding: 0" [src]="p.imageUrl ?? ''" alt="" width="400" height="300" />
          <div class="stack">
            @if (p.category; as c) {
              <a class="small" routerLink="/" [queryParams]="{ category: c.slug }">{{ c.name }}</a>
            }
            <h1>{{ p.name }}</h1>
            <p class="muted">
              @if (p.ratingCount) { <app-stars [rating]="p.ratingAvg" /> {{ p.ratingAvg }} from {{ p.ratingCount }} reviews }
              @else { No reviews yet }
            </p>
            <p class="price" style="font-size: 1.5rem">{{ p.priceCents | money }}</p>
            <p>{{ p.description }}</p>
            @if (p.stock > 0) {
              <div class="row">
                <label class="row">Quantity
                  <input class="quantity" type="number" min="1" [max]="maximum()" [value]="quantity()"
                    (change)="setQuantity($any($event.target))" />
                </label>
                <button type="button" class="primary" (click)="addToCart(p)">Add to cart</button>
              </div>
              <p class="small muted">{{ p.stock }} in stock</p>
            } @else {
              <p class="notice">Sold out</p>
            }
            <div aria-live="polite">
              @if (cart.message(); as message) { <p class="notice error">{{ message }}</p> }
              @else if (added() && !cart.saving()) { <p class="notice">Added. <a routerLink="/cart">View cart</a></p> }
            </div>
          </div>
        </div>
        <app-reviews [productId]="p.id" (reviewed)="product.reload()" />
      </div>
    } @else if (product.error()) {
      <app-load-error [error]="product.error()" (retry)="product.reload()" />
    } @else {
      <div class="skeleton" aria-label="Loading product"></div>
    }
  `,
})
export class ProductPage {
  readonly slug = input.required<string>();

  protected readonly cart = inject(CartStore);
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  protected readonly product = httpResource<ProductDetail>(
    () => `/api/products/${encodeURIComponent(this.slug())}`,
  );
  protected readonly quantity = signal(1);
  protected readonly added = signal(false);
  protected readonly maximum = computed(() =>
    this.product.hasValue() ? Math.min(99, this.product.value().stock) : 1,
  );

  constructor() {
    const title = inject(Title);
    effect(() => {
      if (this.product.hasValue()) title.setTitle(`${this.product.value().name} · Fieldstock`);
    });
  }

  protected setQuantity(field: HTMLInputElement) {
    const value = Math.min(this.maximum(), Math.max(1, Math.trunc(Number(field.value)) || 1));
    this.quantity.set(value);
    field.value = String(value);
  }

  protected async addToCart(p: ProductDetail) {
    if (!this.session.user()) {
      await this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.added.set(true);
    const { id: productId, name, slug, priceCents, stock, imageUrl } = p;
    await this.cart.add({ productId, name, slug, priceCents, stock, imageUrl }, this.quantity());
  }
}
