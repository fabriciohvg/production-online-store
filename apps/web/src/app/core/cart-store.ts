import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import type { Cart, CartItem } from '@shop/contracts';
import { firstValueFrom } from 'rxjs';
import { ApiError, messageOf } from './problem';
import { Session } from './session';

type Line = Omit<CartItem, 'quantity'>;
interface Edit {
  line: Line;
  /** 0 removes the line. */
  quantity: number;
}

const EMPTY: Cart = { version: 0, items: [], totalCents: 0 };

function applyEdit(cart: Cart, { line, quantity }: Edit): Cart {
  const exists = cart.items.some((i) => i.productId === line.productId);
  const items = exists
    ? cart.items.map((i) => (i.productId === line.productId ? { ...i, quantity } : i))
    : [...cart.items, { ...line, quantity }];
  const kept = items.filter((i) => i.quantity > 0);
  return {
    version: cart.version,
    items: kept,
    totalCents: kept.reduce((sum, i) => sum + i.priceCents * i.quantity, 0),
  };
}

/**
 * The visible cart is the last server copy plus the edits still on their way.
 * Rolling back is therefore only "drop the edits". Requests go out one at a time, so quick
 * clicks in this tab never conflict with each other, only with other tabs.
 */
@Service()
export class CartStore {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly server = signal<Cart>(EMPTY);
  private readonly pending = signal<Edit[]>([]);
  private sending = false;

  readonly cart = computed(() => this.pending().reduce(applyEdit, this.server()));
  readonly count = computed(() => this.cart().items.reduce((sum, i) => sum + i.quantity, 0));
  readonly saving = computed(() => this.pending().length > 0);
  readonly loading = signal(false);
  /** Why the last change was undone, or why the cart could not load. */
  readonly message = signal<string | null>(null);

  private readonly userId = computed(() => this.session.user()?.id);

  constructor() {
    effect(() => {
      const userId = this.userId();
      untracked(() => {
        this.server.set(EMPTY);
        this.pending.set([]);
        this.message.set(null);
        if (userId) void this.load();
      });
    });
  }

  async load(): Promise<void> {
    const userId = this.userId();
    this.loading.set(true);
    try {
      const cart = await firstValueFrom(this.http.get<Cart>('/api/cart'));
      if (userId === this.userId()) this.server.set(cart);
    } catch (error) {
      this.message.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  add(line: Line, quantity: number): Promise<void> {
    const existing = this.cart().items.find((i) => i.productId === line.productId);
    return this.setQuantity(line, (existing?.quantity ?? 0) + quantity);
  }

  setQuantity(line: Line, quantity: number): Promise<void> {
    this.message.set(null);
    this.pending.update((edits) => [...edits, { line, quantity }]);
    return this.flush();
  }

  private async flush(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    const userId = this.userId();
    try {
      for (let edit = this.pending()[0]; edit; edit = this.pending()[0]) {
        const cart = await this.send(edit);
        if (userId !== this.userId()) return;
        this.server.set(cart);
        this.pending.update((edits) => edits.slice(1));
      }
    } catch (error) {
      if (userId !== this.userId()) return;
      this.pending.set([]);
      this.message.set(this.explain(error));
      const current = error instanceof ApiError ? error.problem.current : undefined;
      if (current) this.server.set(current as Cart);
      // Without an answer we cannot know whether the change was saved, so ask.
      else await this.load();
    } finally {
      this.sending = false;
    }
  }

  private send({ line, quantity }: Edit): Promise<Cart> {
    const url = `/api/cart/items/${line.productId}`;
    const expectedVersion = this.server().version;
    return firstValueFrom(
      quantity === 0
        ? this.http.delete<Cart>(url, { params: { expectedVersion } })
        : this.http.put<Cart>(url, { quantity, expectedVersion }),
    );
  }

  private explain(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        return 'Your cart was changed in another tab. We undid your last change and loaded the latest cart.';
      }
      const [first] = error.fieldErrors;
      if (first) return `We could not update your cart: ${first.field} ${first.message}.`;
    }
    return `We could not update your cart. ${messageOf(error)}`;
  }
}
