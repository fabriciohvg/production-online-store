import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Order, OrderStatus, OrderStatusEvent } from '@shop/contracts';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';

const STEPS: OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered'];
const isFinal = (status: OrderStatus) => status === 'delivered' || status === 'cancelled';

@Component({
  imports: [DatePipe, RouterLink, MoneyPipe, LoadError],
  template: `
    <div class="stack medium">
      <a routerLink="/orders">All orders</a>
      @if (order.hasValue()) {
        @let o = order.value();
        <div class="row spread">
          <h1>Order {{ o.id.slice(-8) }}</h1>
          <span class="muted small">{{ o.createdAt | date: 'medium' }}</span>
        </div>
        <section class="card stack" aria-live="polite">
          @if (status() === 'cancelled') {
            <p>This order was <span class="badge cancelled">cancelled</span></p>
          } @else {
            <ol class="timeline">
              @for (step of steps; track step; let i = $index) {
                <li [class.done]="i <= reached()">{{ step }}</li>
              }
            </ol>
          }
          @if (reconnecting()) { <p class="muted small">Connection lost. Reconnecting.</p> }
        </section>
        <ul class="lines card">
          @for (item of o.items; track item.productId) {
            <li>
              <span class="grow">{{ item.productName }} <span class="muted">× {{ item.quantity }}</span></span>
              <span class="price">{{ item.unitPriceCents * item.quantity | money }}</span>
            </li>
          }
          <li><strong class="grow">Total</strong><strong class="price">{{ o.totalCents | money }}</strong></li>
        </ul>
      } @else if (order.error()) {
        <app-load-error [error]="order.error()" (retry)="order.reload()" />
      } @else {
        <div class="skeleton" aria-label="Loading order"></div>
      }
    </div>
  `,
})
export class OrderDetail {
  readonly id = input.required<string>();
  protected readonly steps = STEPS;
  protected readonly order = httpResource<Order>(() => `/api/orders/${this.id()}`);

  /** Starts with the loaded status; the stream then moves it forward. */
  protected readonly status = linkedSignal<OrderStatus | undefined>(() =>
    this.order.hasValue() ? this.order.value().status : undefined,
  );
  protected readonly reached = computed(() => STEPS.indexOf(this.status() ?? 'pending'));
  protected readonly reconnecting = signal(false);
  private readonly loaded = computed(() => this.order.hasValue());

  constructor() {
    effect((onCleanup) => {
      if (!this.loaded()) return;
      // EventSource reconnects by itself and sends Last-Event-ID.
      const source = new EventSource(`/api/orders/${this.id()}/events`);
      source.addEventListener('open', () => this.reconnecting.set(false));
      source.addEventListener('status', (message) => {
        const event = JSON.parse(message.data) as OrderStatusEvent;
        const current = this.status();
        // The stream replays the history first; never step back from the loaded status.
        if (
          isFinal(event.status) ||
          !current ||
          STEPS.indexOf(event.status) > STEPS.indexOf(current)
        ) {
          this.status.set(event.status);
        }
        if (isFinal(event.status)) source.close();
      });
      source.addEventListener('error', () => this.reconnecting.set(true));
      onCleanup(() => source.close());
    });
  }
}
