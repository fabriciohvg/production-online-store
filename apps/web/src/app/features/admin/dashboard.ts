import { type HttpResourceRef, httpResource } from '@angular/common/http';
import { Component, computed, signal } from '@angular/core';
import type { SalesRow, SalesStats } from '@shop/contracts';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { type Bar, ColumnChart, RowChart } from './bar-chart';

const DAY_MS = 24 * 60 * 60 * 1000;
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const formatDay = (iso: string) => shortDate.format(new Date(iso));
const count = (n: number, noun: string) =>
  `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

/** A year of daily bars is too thin to read, so long ranges are summed per seven days. */
export function groupByWeek(days: SalesRow[]): SalesRow[] {
  const weeks: SalesRow[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const week = days.slice(Math.max(0, end - 7), end);
    const sum = (key: 'orders' | 'units' | 'revenueCents') => week.reduce((s, d) => s + d[key], 0);
    weeks.unshift({
      label: week[0]?.label ?? '',
      orders: sum('orders'),
      units: sum('units'),
      revenueCents: sum('revenueCents'),
    });
  }
  return weeks;
}

@Component({
  imports: [MoneyPipe, ColumnChart, RowChart, LoadError],
  template: `
    <div class="stack">
      <div class="row spread">
        <h1>Sales</h1>
        <div class="row" role="group" aria-label="Period">
          @for (r of ranges; track r.days) {
            <button type="button" [attr.aria-pressed]="days() === r.days" (click)="days.set(r.days)">{{ r.label }}</button>
          }
        </div>
      </div>

      @if (byDay.error() || byCategory.error()) {
        <app-load-error [error]="byDay.error() ?? byCategory.error()" (retry)="byDay.reload(); byCategory.reload()" />
      }

      @if (byDay.hasValue()) {
        @let stats = byDay.value();
        <div class="grid" style="--min: 260px">
          <div class="card"><p class="muted small">Revenue</p><p class="stat">{{ wholeDollars(stats.totals.revenueCents) }}</p></div>
          <div class="card"><p class="muted small">Orders</p><p class="stat">{{ stats.totals.orders.toLocaleString('en-US') }}</p></div>
          <div class="card"><p class="muted small">Units sold</p><p class="stat">{{ stats.totals.units.toLocaleString('en-US') }}</p></div>
        </div>
        <section class="card stack">
          <h2>Revenue per {{ weekly() ? 'week' : 'day' }}</h2>
          <app-column-chart [bars]="dayBars()" [label]="'Revenue per ' + (weekly() ? 'week' : 'day') + ', table below'" />
          <details>
            <summary>Show as table</summary>
            <div class="table-scroll" style="max-height: 20rem">
              <table>
                <thead><tr><th>{{ weekly() ? 'Week from' : 'Day' }}</th><th class="num">Orders</th><th class="num">Units</th><th class="num">Revenue</th></tr></thead>
                <tbody>
                  @for (r of dayRows(); track r.label) {
                    <tr><td>{{ r.label }}</td><td class="num">{{ r.orders }}</td><td class="num">{{ r.units }}</td><td class="num">{{ r.revenueCents | money }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </details>
        </section>
      } @else if (byDay.isLoading()) {
        <div class="skeleton" aria-label="Loading sales"></div>
      }

      @if (byCategory.hasValue()) {
        <section class="card stack">
          <h2>Revenue by category</h2>
          <app-row-chart [bars]="categoryBars()" label="Revenue by category, table below" />
          <details>
            <summary>Show as table</summary>
            <div class="table-scroll">
              <table>
                <thead><tr><th>Category</th><th class="num">Orders</th><th class="num">Units</th><th class="num">Revenue</th></tr></thead>
                <tbody>
                  @for (r of byCategory.value().rows; track r.label) {
                    <tr><td>{{ r.label }}</td><td class="num">{{ r.orders }}</td><td class="num">{{ r.units }}</td><td class="num">{{ r.revenueCents | money }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </details>
        </section>
      }
      <p class="muted small">Cache: {{ cacheState(byDay) }}. Figures are updated about once a minute.</p>
    </div>
  `,
})
export class Dashboard {
  protected readonly ranges = [
    { days: 30, label: '30 days' },
    { days: 90, label: '90 days' },
    { days: 364, label: '52 weeks' },
  ];
  protected readonly days = signal(30);
  protected readonly weekly = computed(() => this.days() > 120);

  private readonly range = computed(() => {
    const now = Date.now();
    return { from: isoDate(now - (this.days() - 1) * DAY_MS), to: isoDate(now) };
  });
  protected readonly byDay = httpResource<SalesStats>(() => ({
    url: '/api/admin/stats/sales',
    params: { groupBy: 'day', ...this.range() },
  }));
  protected readonly byCategory = httpResource<SalesStats>(() => ({
    url: '/api/admin/stats/sales',
    params: { groupBy: 'category', ...this.range() },
  }));

  protected readonly dayRows = computed(() => {
    const rows = this.byDay.hasValue() ? this.byDay.value().rows : [];
    return this.weekly() ? groupByWeek(rows) : rows;
  });
  protected readonly dayBars = computed(() =>
    this.dayRows().map((r) => this.toBar(r, formatDay(r.label))),
  );
  protected readonly categoryBars = computed(() =>
    (this.byCategory.hasValue() ? this.byCategory.value().rows : []).map((r) =>
      this.toBar(r, r.label),
    ),
  );

  private toBar(row: SalesRow, label: string): Bar {
    return {
      label,
      value: row.revenueCents,
      note: `${count(row.orders, 'order')}, ${count(row.units, 'unit')}`,
    };
  }

  protected wholeDollars(cents: number) {
    return dollars.format(cents / 100);
  }

  protected cacheState(resource: HttpResourceRef<SalesStats | undefined>) {
    return resource.headers()?.get('x-cache')?.toLowerCase() ?? 'waiting';
  }
}
