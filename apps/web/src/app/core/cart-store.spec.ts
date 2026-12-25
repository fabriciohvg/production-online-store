import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Cart } from '@shop/contracts';
import { apiInterceptor } from './api.interceptor';
import { CartStore } from './cart-store';
import { Session } from './session';

const line = {
  productId: 'p1',
  name: 'Chair',
  slug: 'chair',
  priceCents: 100,
  stock: 9,
  imageUrl: null,
};
const cartWith = (version: number, quantity: number): Cart => ({
  version,
  items: quantity ? [{ ...line, quantity }] : [],
  totalCents: quantity * 100,
});

describe('CartStore', () => {
  let store: CartStore;
  let http: HttpTestingController;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(Session).user.set({ id: 'u1', name: 'Uma', email: 'u@x.test', role: 'user' });
    store = TestBed.inject(CartStore);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
    http.expectOne('/api/cart').flush(cartWith(3, 1));
    await settle();
  });
  afterEach(() => http.verify());

  it('shows the change before the server answers', async () => {
    void store.setQuantity(line, 4);
    expect(store.cart()).toEqual(cartWith(3, 4));
    expect(store.saving()).toBe(true);
    const request = http.expectOne('/api/cart/items/p1');
    expect(request.request.body).toEqual({ quantity: 4, expectedVersion: 3 });
    request.flush(cartWith(4, 4));
    await settle();
    expect(store.cart().version).toBe(4);
    expect(store.saving()).toBe(false);
  });

  it('replaces its copy with the server cart on a 409', async () => {
    void store.setQuantity(line, 4);
    http
      .expectOne('/api/cart/items/p1')
      .flush(
        { type: 'x', title: 'Stale', status: 409, requestId: 'r', current: cartWith(8, 2) },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(store.cart()).toEqual(cartWith(8, 2));
    expect(store.message()).toContain('another tab');
  });

  it('rolls back and asks for the cart again after any other failure', async () => {
    void store.setQuantity(line, 4);
    http.expectOne('/api/cart/items/p1').flush(null, { status: 503, statusText: 'Down' });
    await settle();
    expect(store.cart()).toEqual(cartWith(3, 1));
    http.expectOne('/api/cart').flush(cartWith(3, 1));
    await settle();
    expect(store.message()).toContain('could not update');
  });

  it('sends quick changes one after another, each with the version of the previous answer', async () => {
    void store.setQuantity(line, 2);
    void store.setQuantity(line, 0);
    expect(store.cart().items).toEqual([]);
    http.expectOne('/api/cart/items/p1').flush(cartWith(4, 2));
    await settle();
    expect(store.cart().items).toEqual([]);
    http.expectOne('/api/cart/items/p1?expectedVersion=4').flush(cartWith(5, 0));
    await settle();
    expect(store.cart()).toEqual(cartWith(5, 0));
  });
});
