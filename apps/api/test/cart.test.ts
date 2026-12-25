import { afterAll, beforeAll, expect, it } from 'vitest';
import { as, createProduct, createTestApp, createUser, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(() => app.close());

it('answers a stale version with 409 and the current cart', async () => {
  const user = await createUser(app);
  const product = await createProduct(app);
  const call = as(app, user);
  const url = `/api/cart/items/${product.id}`;

  expect((await call('GET', '/api/cart')).json()).toEqual({ version: 0, items: [], totalCents: 0 });
  const first = await call('PUT', url, { quantity: 2, expectedVersion: 0 });
  expect(first.json()).toMatchObject({ version: 1, totalCents: 2000 });

  const stale = await call('PUT', url, { quantity: 5, expectedVersion: 0 });
  expect(stale.statusCode).toBe(409);
  expect(stale.json().current).toEqual(first.json());

  const staleDelete = await call('DELETE', `${url}?expectedVersion=0`);
  expect(staleDelete.statusCode).toBe(409);
  const removed = await call('DELETE', `${url}?expectedVersion=1`);
  expect(removed.json()).toMatchObject({ version: 2, items: [] });
});

it('lets exactly one of several simultaneous edits win', async () => {
  const user = await createUser(app);
  const product = await createProduct(app);
  const responses = await Promise.all(
    [1, 2, 3, 4, 5].map((quantity) =>
      as(app, user)('PUT', `/api/cart/items/${product.id}`, { quantity, expectedVersion: 0 }),
    ),
  );
  expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409, 409]);
});

it('does not change the version when the edit itself is invalid', async () => {
  const user = await createUser(app);
  const product = await createProduct(app, { stock: 3 });
  const response = await as(app, user)('PUT', `/api/cart/items/${product.id}`, {
    quantity: 4,
    expectedVersion: 0,
  });
  expect(response.statusCode).toBe(422);
  expect(response.json().errors).toEqual([
    { field: 'quantity', code: 'stock', message: 'only 3 in stock' },
  ]);
  expect((await as(app, user)('GET', '/api/cart')).json().version).toBe(0);
});
