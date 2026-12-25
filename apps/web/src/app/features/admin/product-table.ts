import { DatePipe } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { AdminProduct, Page } from '@shop/contracts';
import { firstValueFrom } from 'rxjs';
import { messageOf } from '../../core/problem';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Pagination } from '../../ui/pagination';

const COLUMNS = [
  { key: 'name', label: 'Name', numeric: false },
  { key: 'priceCents', label: 'Price', numeric: true },
  { key: 'stock', label: 'Stock', numeric: true },
  { key: 'createdAt', label: 'Added', numeric: false },
];

@Component({
  imports: [DatePipe, RouterLink, MoneyPipe, Pagination, LoadError],
  template: `
    <div class="stack">
      <div class="row spread">
        <h1>Products</h1>
        <a class="button primary" routerLink="/admin/products/new">New product</a>
      </div>
      <form role="search" class="row" (submit)="$event.preventDefault(); go({ q: search.value, page: null })">
        <input #search type="search" class="grow" aria-label="Search products" [value]="q() ?? ''" />
        <button>Search</button>
      </form>
      @if (deleteError(); as message) { <p class="notice error" role="alert">{{ message }}</p> }
      @if (products.error()) {
        <app-load-error [error]="products.error()" (retry)="products.reload()" />
      } @else if (last(); as result) {
        <div class="card table-scroll" [attr.aria-busy]="products.isLoading()">
          <table>
            <thead>
              <tr>
                @for (c of columns; track c.key) {
                  <th [class.num]="c.numeric" [attr.aria-sort]="ariaSort(c.key)">
                    <button type="button" (click)="toggleSort(c.key)">{{ c.label }} {{ arrow(c.key) }}</button>
                  </th>
                }
                <th><span class="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of result.items; track p.id) {
                <tr>
                  <td>{{ p.name }}</td>
                  <td class="num">{{ p.priceCents | money }}</td>
                  <td class="num">{{ p.stock }}</td>
                  <td>{{ p.createdAt | date: 'mediumDate' }}</td>
                  <td>
                    <span class="row" style="flex-wrap: nowrap; justify-content: end">
                      <a [routerLink]="['/admin/products', p.id]" [attr.aria-label]="'Edit ' + p.name">Edit</a>
                      <button type="button" class="plain danger" [attr.aria-label]="'Delete ' + p.name" (click)="remove(p)">Delete</button>
                    </span>
                  </td>
                </tr>
              } @empty { <tr><td colspan="5" class="muted">No products match.</td></tr> }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="result.page" [pageSize]="result.pageSize" [total]="result.total" (pageChange)="go({ page: $event })" />
      } @else {
        <div class="skeleton" aria-label="Loading products"></div>
      }
    </div>
  `,
})
export class ProductTable {
  readonly page = input<string>();
  readonly sort = input<string>();
  readonly q = input<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly columns = COLUMNS;
  protected readonly currentSort = computed(() => this.sort() ?? '-createdAt');
  protected readonly deleteError = signal('');

  protected readonly products = httpResource<Page<AdminProduct>>(() => {
    const q = this.q();
    return {
      url: '/api/admin/products',
      params: { page: this.page() ?? 1, pageSize: 20, sort: this.currentSort(), ...(q && { q }) },
    };
  });

  /** Keeps the previous page on screen while the next one loads. */
  protected readonly last = linkedSignal<
    Page<AdminProduct> | undefined,
    Page<AdminProduct> | undefined
  >({
    source: () => (this.products.hasValue() ? this.products.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected go(queryParams: Record<string, string | number | null>) {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }

  protected toggleSort(key: string) {
    this.go({ sort: this.currentSort() === key ? `-${key}` : key, page: null });
  }

  protected ariaSort(key: string) {
    if (this.currentSort() === key) return 'ascending';
    return this.currentSort() === `-${key}` ? 'descending' : null;
  }

  protected arrow(key: string) {
    const direction = this.ariaSort(key);
    if (!direction) return '';
    return direction === 'ascending' ? '↑' : '↓';
  }

  protected async remove(product: AdminProduct) {
    if (!confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
    this.deleteError.set('');
    try {
      await firstValueFrom(this.http.delete(`/api/admin/products/${product.id}`));
      this.products.reload();
    } catch (error) {
      this.deleteError.set(messageOf(error));
    }
  }
}
