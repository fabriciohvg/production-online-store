import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OrderSummary, Page } from '@shop/contracts';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Pagination } from '../../ui/pagination';

@Component({
  imports: [DatePipe, RouterLink, MoneyPipe, Pagination, LoadError],
  template: `
    <div class="stack">
      <h1>Orders</h1>
      @if (orders.hasValue()) {
        @let result = orders.value();
        @if (result.total) {
          <div class="card table-scroll">
            <table>
              <thead><tr><th>Placed</th><th>Status</th><th class="num">Items</th><th class="num">Total</th><th><span class="visually-hidden">Open</span></th></tr></thead>
              <tbody>
                @for (o of result.items; track o.id) {
                  <tr>
                    <td>{{ o.createdAt | date: 'medium' }}</td>
                    <td><span class="badge" [class]="o.status">{{ o.status }}</span></td>
                    <td class="num">{{ o.itemCount }}</td>
                    <td class="num">{{ o.totalCents | money }}</td>
                    <td><a [routerLink]="['/orders', o.id]">View order</a></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-pagination [page]="result.page" [pageSize]="result.pageSize" [total]="result.total" (pageChange)="page.set($event)" />
        } @else {
          <p>You have no orders yet. <a routerLink="/">Browse products</a></p>
        }
      } @else if (orders.error()) {
        <app-load-error [error]="orders.error()" (retry)="orders.reload()" />
      } @else {
        <div class="skeleton" aria-label="Loading orders"></div>
      }
    </div>
  `,
})
export class OrderList {
  protected readonly page = signal(1);
  protected readonly orders = httpResource<Page<OrderSummary>>(() => ({
    url: '/api/orders',
    params: { page: this.page(), pageSize: 10 },
  }));
}
