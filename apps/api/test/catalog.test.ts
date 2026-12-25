import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { productPageQuery } from '../src/modules/catalog/repository.ts';
import { as, createProduct, createTestApp, createUser, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(() => app.close());

async function createCategory(parentId: string | null = null) {
  const slug = `cat-${randomUUID()}`;
  const { id } = await app.db
    .insertInto('categories')
    .values({ name: slug, slug, parent_id: parentId })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { id, slug };
}

async function collect(query: string) {
  const items: { id: string; priceCents: number }[] = [];
  let cursor: string | null = null;
  do {
    const url: string = `/api/products?limit=3&${query}${cursor ? `&cursor=${cursor}` : ''}`;
    const response = await app.inject(url);
    expect(response.statusCode).toBe(200);
    const page = response.json();
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

describe('product list', () => {
  it.each(['newest', 'price_asc', 'price_desc', 'rating'])(
    'visits every product once with sort=%s, even when sort values are equal',
    async (sort) => {
      const category = await createCategory();
      const ids = [];
      for (let i = 0; i < 10; i++) {
        // Microsecond differences and duplicates are what break naive cursors.
        const created_at = `2026-01-01T00:00:00.00000${i % 4}Z`;
        const p = await createProduct(app, {
          category_id: category.id,
          created_at,
          price_cents: 100 * (i % 3),
        });
        ids.push(p.id);
      }
      const items = await collect(`sort=${sort}&category=${category.slug}`);
      expect(items.map((i) => i.id).sort()).toEqual(ids.sort());
      const prices = items.map((i) => i.priceCents);
      if (sort === 'price_asc') expect(prices).toEqual([...prices].sort((a, b) => a - b));
      if (sort === 'price_desc') expect(prices).toEqual([...prices].sort((a, b) => b - a));
    },
  );

  it('includes subcategories and applies the price range', async () => {
    const parent = await createCategory();
    const child = await createCategory(parent.id);
    await createProduct(app, { category_id: child.id, price_cents: 100 });
    const match = await createProduct(app, { category_id: child.id, price_cents: 200 });
    const items = await collect(`category=${parent.slug}&minPrice=150&maxPrice=250`);
    expect(items.map((i) => i.id)).toEqual([match.id]);
  });

  it('searches by word form and survives odd input', async () => {
    const word = `zy${randomUUID().slice(0, 6).replace(/\d/g, 'q')}`;
    const match = await createProduct(app, { name: `${word} running shoes` });
    expect((await collect(`q=${word}%20shoe`)).map((i) => i.id)).toEqual([match.id]);
    for (const q of ["'", '"', '&|!', "'; drop table products; --", '   ']) {
      expect((await app.inject(`/api/products?q=${encodeURIComponent(q)}`)).statusCode).toBe(200);
    }
  });

  it('can answer a search from the GIN index', async () => {
    // The test table is tiny, so forbid the sequential scan and ask whether the index fits.
    const plan = await app.db.transaction().execute(async (trx) => {
      await sql`set local enable_seqscan = off`.execute(trx);
      await sql`set local enable_indexscan = off`.execute(trx);
      return sql`explain ${productPageQuery({ q: 'tent' }, 'newest', null, 25)}`.execute(trx);
    });
    expect(JSON.stringify(plan.rows)).toContain('products_search_idx');
  });

  it('rejects unknown sorts and cursors from another sort', async () => {
    await createProduct(app);
    await createProduct(app);
    const bad = await app.inject('/api/products?sort=password');
    expect(bad.statusCode).toBe(422);
    expect(bad.json().errors[0].field).toBe('sort');
    const { nextCursor } = (await app.inject('/api/products?limit=1')).json();
    const mixed = await app.inject(`/api/products?sort=rating&cursor=${nextCursor}`);
    expect(mixed.statusCode).toBe(422);
    expect((await app.inject('/api/products?cursor=garbage')).statusCode).toBe(422);
  });
});

describe('reviews', () => {
  it('allows one per customer and keeps the average right under concurrency', async () => {
    const product = await createProduct(app);
    const users = await Promise.all(Array.from({ length: 8 }, () => createUser(app)));
    const url = `/api/products/${product.id}/reviews`;
    const responses = await Promise.all(
      users.map((u, i) => as(app, u)('POST', url, { rating: i < 4 ? 5 : 2, body: 'Fine item' })),
    );
    expect(responses.map((r) => r.statusCode)).toEqual(Array(8).fill(201));
    const detail = (await app.inject(`/api/products/${product.slug}`)).json();
    expect(detail).toMatchObject({ ratingAvg: 3.5, ratingCount: 8 });

    const again = await as(app, users[0] as never)('POST', url, {
      rating: 1,
      body: 'Changed my mind',
    });
    expect(again.statusCode).toBe(409);
    const page = (await app.inject(`${url}?page=2&pageSize=5`)).json();
    expect(page).toMatchObject({ page: 2, pageSize: 5, total: 8 });
    expect(page.items).toHaveLength(3);
  });

  it('requires a session', async () => {
    const product = await createProduct(app);
    const response = await app.inject({
      method: 'POST',
      url: `/api/products/${product.id}/reviews`,
      payload: { rating: 5, body: 'Nice' },
    });
    expect(response.statusCode).toBe(401);
  });
});
