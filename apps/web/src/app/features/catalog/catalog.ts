import { HttpClient, httpResource } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Category, ProductList, ProductSort, ProductSummary } from '@shop/contracts';
import type { Subscription } from 'rxjs';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Stars } from '../../ui/stars';

const SORTS: { value: ProductSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price, low to high' },
  { value: 'price_desc', label: 'Price, high to low' },
  { value: 'rating', label: 'Best rated' },
];
const TYPING_PAUSE_MS = 300;

/** Whole dollars in the URL, cents for the API. Anything that is not a price is ignored. */
function toCents(dollars: string | undefined): number | undefined {
  const value = Number(dollars);
  return dollars && value >= 0 && value <= 1_000_000 ? Math.round(value * 100) : undefined;
}

@Component({
  imports: [RouterLink, MoneyPipe, Stars, LoadError],
  template: `
    <div class="sidebar-layout">
      <form class="stack card" role="search" (submit)="$event.preventDefault()">
        <label class="field"><span class="label">Search</span>
          <input type="search" [value]="q() ?? ''" (input)="search($any($event.target).value)" placeholder="tent, desk lamp" />
        </label>
        <label class="field"><span class="label">Category</span>
          <select (change)="filter({ category: $any($event.target).value })">
            <option value="">All categories</option>
            @for (c of categoryOptions(); track c.slug) {
              <option [value]="c.slug" [selected]="c.slug === category()">{{ c.label }}</option>
            }
          </select>
        </label>
        <fieldset class="row" style="border: 0; padding: 0; margin: 0; flex-wrap: nowrap">
          <label class="field"><span class="label">Min $</span>
            <input type="number" min="0" [value]="minPrice() ?? ''" (change)="filter({ minPrice: $any($event.target).value })" />
          </label>
          <label class="field"><span class="label">Max $</span>
            <input type="number" min="0" [value]="maxPrice() ?? ''" (change)="filter({ maxPrice: $any($event.target).value })" />
          </label>
        </fieldset>
        <label class="field"><span class="label">Sort by</span>
          <select (change)="filter({ sort: $any($event.target).value })">
            @for (s of sorts; track s.value) {
              <option [value]="s.value" [selected]="s.value === currentSort()">{{ s.label }}</option>
            }
          </select>
        </label>
        <a routerLink="/">Clear filters</a>
      </form>

      <section class="stack" aria-label="Products" [attr.aria-busy]="loading()">
        <h1>{{ heading() }}</h1>
        <ul class="grid">
          @for (p of items(); track p.id) {
            <li>
              <a class="card product-card" [routerLink]="['/products', p.slug]">
                <img class="picture" [src]="p.imageUrl ?? ''" alt="" loading="lazy" width="400" height="300" />
                <span class="body">
                  <span>{{ p.name }}</span>
                  <span class="price">{{ p.priceCents | money }}</span>
                  <span class="small muted">
                    @if (p.ratingCount) { <app-stars [rating]="p.ratingAvg" /> ({{ p.ratingCount }}) } @else { No reviews yet }
                    @if (p.stock === 0) { · Sold out }
                  </span>
                </span>
              </a>
            </li>
          }
          @if (loading()) {
            @for (n of skeletons; track n) { <li class="skeleton" aria-hidden="true"></li> }
          }
        </ul>
        @if (error(); as e) {
          <app-load-error [error]="e" (retry)="loadMore()" />
        } @else if (!loading() && items().length === 0) {
          <p class="muted">No products match. Try fewer words or a wider price range.</p>
        } @else if (nextCursor()) {
          <div #sentinel class="row" style="justify-content: center">
            <button type="button" (click)="loadMore()" [disabled]="loading()">Load more</button>
          </div>
        }
      </section>
    </div>
  `,
})
export class Catalog {
  // The URL is the state: the router writes these inputs from the query string.
  readonly q = input<string>();
  readonly category = input<string>();
  readonly minPrice = input<string>();
  readonly maxPrice = input<string>();
  readonly sort = input<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly sorts = SORTS;
  protected readonly skeletons = [1, 2, 3, 4, 5, 6, 7, 8];
  protected readonly items = signal<ProductSummary[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);

  private readonly categories = httpResource<Category[]>(() => '/api/categories');
  protected readonly categoryOptions = computed(() =>
    (this.categories.hasValue() ? this.categories.value() : []).map((c) => ({
      slug: c.slug,
      name: c.name,
      label: '\u00a0\u00a0\u00a0'.repeat(c.depth) + c.name,
    })),
  );
  protected readonly currentSort = computed(
    () => SORTS.find((s) => s.value === this.sort())?.value ?? 'newest',
  );
  protected readonly heading = computed(() => {
    const category = this.categoryOptions().find((c) => c.slug === this.category())?.name;
    const q = this.q();
    if (q) return `Results for “${q}”${category ? ` in ${category}` : ''}`;
    return category ?? 'All products';
  });

  private readonly params = computed(() => {
    const values = {
      q: this.q(),
      category: this.category(),
      minPrice: toCents(this.minPrice()),
      maxPrice: toCents(this.maxPrice()),
      sort: this.currentSort(),
    };
    return Object.fromEntries(
      Object.entries(values).filter(
        (entry): entry is [string, string | number] => !!entry[1] || entry[1] === 0,
      ),
    );
  });

  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private request: Subscription | undefined;
  private typing: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.params();
      untracked(() => {
        this.items.set([]);
        this.nextCursor.set(null);
        this.loadMore();
      });
    });

    // Observing again after each page also covers a page too short to push the button away.
    afterRenderEffect((onCleanup) => {
      this.items();
      const element = this.sentinel()?.nativeElement;
      if (!element) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting && !this.loading()) this.loadMore();
        },
        { rootMargin: '600px' },
      );
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });

    inject(DestroyRef).onDestroy(() => {
      this.request?.unsubscribe();
      clearTimeout(this.typing);
    });
  }

  protected loadMore() {
    // Cancelling the previous request keeps an old, slow answer out of the new list.
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    const cursor = this.nextCursor();
    this.request = this.http
      .get<ProductList>('/api/products', {
        params: { ...this.params(), ...(cursor && { cursor }) },
      })
      .subscribe({
        next: (page) => {
          this.items.update((items) => [...items, ...page.items]);
          this.nextCursor.set(page.nextCursor);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  protected search(text: string) {
    clearTimeout(this.typing);
    this.typing = setTimeout(() => this.filter({ q: text.trim() }, true), TYPING_PAUSE_MS);
  }

  protected filter(change: Record<string, string>, replaceUrl = false) {
    const queryParams = Object.fromEntries(
      Object.entries(change).map(([key, value]) => [key, value || null]),
    );
    void this.router.navigate(['/'], { queryParams, queryParamsHandling: 'merge', replaceUrl });
  }
}
