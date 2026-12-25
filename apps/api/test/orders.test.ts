import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { processOutbox } from '../src/lib/outbox.ts';
import {
  addToCart,
  as,
  createProduct,
  createTestApp,
  createUser,
  type TestApp,
} from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(() => app.close());

const key = () => ({ 'idempotency-key': randomUUID() });
const stockOf = async (id: string) =>
  (
    await app.db
      .selectFrom('products')
      .select('stock')
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
  ).stock;

/** Runs outbox batches until nothing is due. */
async function drainOutbox() {
  while (
    await processOutbox(app.db, 0, (error) => {
      throw error;
    })
  );
}

describe('checkout', () => {
  it('sells the last item once when 20 customers check out in parallel', async () => {
    const product = await createProduct(app, { stock: 1 });
    const users = await Promise.all(Array.from({ length: 20 }, () => createUser(app)));
    await Promise.all(users.map((user) => addToCart(app, user, product.id)));

    const responses = await Promise.all(
      users.map((user) => as(app, user)('POST', '/api/orders', undefined, key())),
    );

    const codes = responses.map((r) => r.statusCode).sort();
    expect(codes).toEqual([201, ...Array(19).fill(409)]);
    expect(await stockOf(product.id)).toBe(0);
    const { n } = await app.db
      .selectFrom('order_items')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('product_id', '=', product.id)
      .executeTakeFirstOrThrow();
    expect(n).toBe(1);
  });

  it('returns the same order for a retried request', async () => {
    const product = await createProduct(app, { stock: 5 });
    const user = await createUser(app);
    await addToCart(app, user, product.id, 2);
    const headers = key();

    const first = await as(app, user)('POST', '/api/orders', undefined, headers);
    const retry = await as(app, user)('POST', '/api/orders', undefined, headers);

    expect(first.statusCode).toBe(201);
    expect(retry.statusCode).toBe(200);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.json()).toEqual(first.json());
    expect(await stockOf(product.id)).toBe(3);
  });

  it('creates one order when the same request arrives 10 times at once', async () => {
    const product = await createProduct(app, { stock: 5 });
    const user = await createUser(app);
    await addToCart(app, user, product.id);
    const headers = key();

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => as(app, user)('POST', '/api/orders', undefined, headers)),
    );

    expect(responses.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(responses.filter((r) => r.statusCode === 200)).toHaveLength(9);
    expect(new Set(responses.map((r) => r.json().id)).size).toBe(1);
    expect(await stockOf(product.id)).toBe(4);
  });

  it('does not deadlock when carts share products added in opposite order', async () => {
    const a = await createProduct(app, { stock: 100 });
    const b = await createProduct(app, { stock: 100 });
    const users = await Promise.all(Array.from({ length: 10 }, () => createUser(app)));
    await Promise.all(
      users.map(async (user, i) => {
        const [first, second] = i % 2 ? [a, b] : [b, a];
        await addToCart(app, user, first.id, 1, 0);
        await addToCart(app, user, second.id, 1, 1);
      }),
    );
    const responses = await Promise.all(
      users.map((user) => as(app, user)('POST', '/api/orders', undefined, key())),
    );
    expect(responses.map((r) => r.statusCode)).toEqual(Array(10).fill(201));
    expect(await stockOf(a.id)).toBe(90);
  });

  it('changes nothing when one item of several is out of stock', async () => {
    const plenty = await createProduct(app, { stock: 5 });
    const scarce = await createProduct(app, { stock: 1 });
    const user = await createUser(app);
    await addToCart(app, user, plenty.id, 1, 0);
    await addToCart(app, user, scarce.id, 1, 1);
    await app.db.updateTable('products').set({ stock: 0 }).where('id', '=', scarce.id).execute();

    const response = await as(app, user)('POST', '/api/orders', undefined, key());

    expect(response.statusCode).toBe(409);
    expect(response.json().errors[0].field).toBe(scarce.id);
    expect(await stockOf(plenty.id)).toBe(5);
    expect((await as(app, user)('GET', '/api/cart')).json().items).toHaveLength(2);
  });

  it('rejects an empty cart and a missing key', async () => {
    const user = await createUser(app);
    expect((await as(app, user)('POST', '/api/orders', undefined, key())).statusCode).toBe(409);
    const missing = await as(app, user)('POST', '/api/orders');
    expect(missing.statusCode).toBe(422);
    expect(missing.json().errors[0].field).toBe('idempotency-key');
  });

  it('keeps the price and name an order was placed with', async () => {
    const product = await createProduct(app, { price_cents: 500, name: 'Old name' });
    const user = await createUser(app);
    await addToCart(app, user, product.id);
    const { id } = (await as(app, user)('POST', '/api/orders', undefined, key())).json();
    await app.db.deleteFrom('products').where('id', '=', product.id).execute();

    const order = (await as(app, user)('GET', `/api/orders/${id}`)).json();
    expect(order.items[0]).toMatchObject({ productName: 'Old name', unitPriceCents: 500 });
  });

  it("hides other customers' orders", async () => {
    const product = await createProduct(app);
    const [owner, stranger] = [await createUser(app), await createUser(app)];
    await addToCart(app, owner, product.id);
    const { id } = (await as(app, owner)('POST', '/api/orders', undefined, key())).json();
    expect((await as(app, stranger)('GET', `/api/orders/${id}`)).statusCode).toBe(404);
    expect((await as(app, stranger)('GET', `/api/orders/${id}/events`)).statusCode).toBe(404);
  });
});

describe('order events', () => {
  it('streams every status, closes at the end, and resumes after Last-Event-ID', async () => {
    const server = await createTestApp();
    const base = await server.listen({ port: 0, host: '127.0.0.1' });
    try {
      const product = await createProduct(server);
      const user = await createUser(server);
      await addToCart(server, user, product.id);
      const { id } = (await as(server, user)('POST', '/api/orders', undefined, key())).json();
      const url = `${base}/api/orders/${id}/events`;

      const live = await fetch(url, { headers: { cookie: user.cookie } });
      expect(live.headers.get('content-type')).toBe('text/event-stream');
      const text = live.text(); // resolves only when the server ends the stream
      await drainOutbox();
      const statuses = (body: string) => [...body.matchAll(/"status":"(\w+)"/g)].map((m) => m[1]);
      expect(statuses(await text)).toEqual(['pending', 'paid', 'shipped', 'delivered']);

      const secondId = [...(await text).matchAll(/^id: (\d+)$/gm)][1]?.[1] ?? '';
      const resumed = await fetch(url, {
        headers: { cookie: user.cookie, 'last-event-id': secondId },
      });
      expect(statuses(await resumed.text())).toEqual(['shipped', 'delivered']);
    } finally {
      await server.close();
    }
  });
});

describe('outbox', () => {
  it('retries a failing message later and still processes the rest', async () => {
    const bad = await app.db
      .insertInto('outbox')
      .values({ topic: 'unknown', payload: '{"orderId":"x"}' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const errors: number[] = [];
    while (await processOutbox(app.db, 0, (_, id) => errors.push(id)));
    const row = await app.db
      .selectFrom('outbox')
      .select(['attempts', 'last_error', 'processed_at'])
      .where('id', '=', bad.id)
      .executeTakeFirstOrThrow();
    expect(errors).toContain(bad.id);
    expect(row).toMatchObject({ attempts: 1, processed_at: null });
    expect(row.last_error).toContain('No handler');
    await app.db.deleteFrom('outbox').where('id', '=', bad.id).execute();
  });

  it('gives each message to one worker only', async () => {
    const product = await createProduct(app, { stock: 100 });
    const users = await Promise.all(Array.from({ length: 12 }, () => createUser(app)));
    const ids = await Promise.all(
      users.map(async (user) => {
        await addToCart(app, user, product.id);
        return (await as(app, user)('POST', '/api/orders', undefined, key())).json().id as string;
      }),
    );
    await Promise.all([drainOutbox(), drainOutbox(), drainOutbox()]);
    await drainOutbox();
    const events = await app.db
      .selectFrom('order_events')
      .select('status')
      .where('order_id', 'in', ids)
      .execute();
    expect(events).toHaveLength(12 * 4);
  });
});
