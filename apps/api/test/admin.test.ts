import { randomUUID } from 'node:crypto';
import { MAX_IMAGE_BYTES } from '@shop/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { refreshSalesStats } from '../src/lib/outbox.ts';
import {
  addToCart,
  as,
  createProduct,
  createTestApp,
  createUser,
  type TestApp,
  type TestUser,
} from './helpers.ts';

let app: TestApp;
let admin: TestUser;
beforeAll(async () => {
  app = await createTestApp();
  admin = await createUser(app, 'admin');
});
afterAll(() => app.close());

const validProduct = () => ({
  name: 'New product',
  slug: `new-${randomUUID()}`,
  description: 'Text',
  priceCents: 1500,
  stock: 3,
  categoryId: null,
});

describe('access', () => {
  it('gives visitors 401 and normal users 403 on every admin route', async () => {
    const user = await createUser(app);
    const routes = [
      ['GET', '/api/admin/products'],
      ['POST', '/api/admin/products'],
      ['PATCH', `/api/admin/products/${randomUUID()}`],
      ['DELETE', `/api/admin/products/${randomUUID()}`],
      ['POST', '/api/admin/uploads/presign'],
      ['GET', '/api/admin/stats/sales'],
    ] as const;
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url })).statusCode).toBe(401);
      expect((await as(app, user)(method, url)).statusCode).toBe(403);
    }
  });

  it('ignores a role sent at sign-up', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: { origin: app.config.APP_ORIGIN },
      payload: {
        name: 'Eve',
        email: `${randomUUID()}@example.test`,
        password: 'password123',
        role: 'admin',
      },
    });
    const cookie = response.cookies
      .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
      .join('; ');
    const probe = await app.inject({ url: '/api/admin/products', headers: { cookie } });
    expect(probe.statusCode).toBe(response.statusCode === 200 ? 403 : 401);
  });

  it('sets an httpOnly, same-site cookie and ends the session at logout', async () => {
    const email = `${randomUUID()}@example.test`;
    const headers = { origin: app.config.APP_ORIGIN };
    const signUp = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers,
      payload: { name: 'A', email, password: 'password123' },
    });
    const session = signUp.cookies.find((c) => c.name.includes('session_token'));
    expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' });

    const cookie = `${session?.name}=${encodeURIComponent(session?.value ?? '')}`;
    expect((await app.inject({ url: '/api/cart', headers: { cookie } })).statusCode).toBe(200);
    await app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { ...headers, cookie },
    });
    expect((await app.inject({ url: '/api/cart', headers: { cookie } })).statusCode).toBe(401);
  });

  it('uses the shared error shape for auth failures', async () => {
    const payload = { email: `${randomUUID()}@example.test`, password: 'wrong-password' };
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin: app.config.APP_ORIGIN },
      payload,
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      status: 401,
      title: expect.any(String),
      requestId: expect.any(String),
    });
  });

  it('limits password guesses', async () => {
    const limited = await createTestApp({ AUTH_RATE_LIMIT_PER_MINUTE: 2 });
    const attempt = () =>
      limited.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: { origin: limited.config.APP_ORIGIN },
        payload: { email: 'nobody@example.test', password: 'wrong-password' },
      });
    const codes = [await attempt(), await attempt(), await attempt()].map((r) => r.statusCode);
    await limited.close();
    expect(codes).toEqual([401, 401, 429]);
  });
});

describe('products', () => {
  it('reports every invalid field at once', async () => {
    const response = await as(app, admin)('POST', '/api/admin/products', {
      ...validProduct(),
      name: 'x',
      priceCents: -1,
      stock: '5',
      surprise: true,
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      title: 'Validation failed',
      requestId: expect.stringMatching(/^req-/),
    });
    const errors = response.json().errors as { field: string; code: string; message: string }[];
    expect(errors.map((e) => e.field).sort()).toEqual(['name', 'priceCents', 'stock', 'surprise']);
    expect(errors.find((e) => e.field === 'priceCents')).toEqual({
      field: 'priceCents',
      code: 'minimum',
      message: 'must be >= 0',
    });
  });

  it('creates, updates and deletes; a duplicate slug is a field error', async () => {
    const call = as(app, admin);
    const input = validProduct();
    const created = await call('POST', '/api/admin/products', input);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ ...input, imageKey: null });

    const duplicate = await call('POST', '/api/admin/products', input);
    expect(duplicate.statusCode).toBe(422);
    expect(duplicate.json().errors[0]).toMatchObject({ field: 'slug', code: 'unique' });

    const url = `/api/admin/products/${created.json().id}`;
    const updated = await call('PATCH', url, { priceCents: 99 });
    expect(updated.json()).toMatchObject({ priceCents: 99, name: input.name });
    expect((await call('PATCH', url, { categoryId: randomUUID() })).json().errors[0].field).toBe(
      'categoryId',
    );
    expect((await call('DELETE', url)).statusCode).toBe(204);
    expect((await call('GET', url)).statusCode).toBe(404);
  });

  it('gives carts a new version when their product is deleted', async () => {
    const product = await createProduct(app);
    const user = await createUser(app);
    await addToCart(app, user, product.id);
    await as(app, admin)('DELETE', `/api/admin/products/${product.id}`);
    expect((await as(app, user)('GET', '/api/cart')).json()).toMatchObject({
      version: 2,
      items: [],
    });
  });
});

describe('uploads', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const presign = (body: object) => as(app, admin)('POST', '/api/admin/uploads/presign', body);

  it('lets the client PUT exactly what was signed, then use the image', async () => {
    const { url, key, publicUrl } = (
      await presign({ contentType: 'image/png', contentLength: png.length })
    ).json();
    const put = (body: Buffer, type: string) =>
      fetch(url, { method: 'PUT', body: new Uint8Array(body), headers: { 'content-type': type } });

    expect((await put(png, 'text/html')).status).toBe(403);
    expect((await put(Buffer.concat([png, png]), 'image/png')).status).toBe(403);

    const beforeUpload = await as(app, admin)('POST', '/api/admin/products', {
      ...validProduct(),
      imageKey: key,
    });
    expect(beforeUpload.json().errors[0].field).toBe('imageKey');

    expect((await put(png, 'image/png')).status).toBe(200);
    const created = await as(app, admin)('POST', '/api/admin/products', {
      ...validProduct(),
      imageKey: key,
    });
    expect(created.json()).toMatchObject({ imageKey: key, imageUrl: publicUrl });

    const image = await fetch(publicUrl);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await image.arrayBuffer()).equals(png)).toBe(true);
  });

  it('refuses other types and files that are too large', async () => {
    const type = await presign({ contentType: 'image/svg+xml', contentLength: 10 });
    expect(type.json().errors[0].field).toBe('contentType');
    const size = await presign({ contentType: 'image/png', contentLength: MAX_IMAGE_BYTES + 1 });
    expect(size.json().errors[0].field).toBe('contentLength');
  });
});

describe('sales statistics', () => {
  it('aggregates orders and serves the second request from the cache', async () => {
    const user = await createUser(app);
    const day = '2001-02-03'; // a day no other test uses
    const category = await app.db
      .insertInto('categories')
      .values({ name: 'Stats', slug: `stats-${randomUUID()}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    const categorized = await createProduct(app, { category_id: category.id });
    const loose = await createProduct(app);
    const { id } = await app.db
      .insertInto('orders')
      .values({
        user_id: user.id,
        status: 'delivered',
        total_cents: 700,
        idempotency_key: randomUUID(),
        created_at: `${day}T12:00:00Z`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await app.db
      .insertInto('order_items')
      .values([
        {
          order_id: id,
          product_id: categorized.id,
          quantity: 2,
          unit_price_cents: 100,
          product_name: 'a',
        },
        {
          order_id: id,
          product_id: loose.id,
          quantity: 1,
          unit_price_cents: 500,
          product_name: 'b',
        },
      ])
      .execute();
    await refreshSalesStats(app.db);

    // A unique range per run keeps entries from earlier runs out of the way.
    const from = `2001-01-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;
    const flushKeys = ['day', 'category'].map((g) => `stats:sales:${g}:${from}:${day}`);
    const { Redis } = await import('iovalkey');
    const redis = new Redis(app.config.CACHE_URL);
    await redis.del(...flushKeys);
    redis.disconnect();

    const url = `/api/admin/stats/sales?from=${from}&to=${day}&groupBy=`;
    const byDay = await as(app, admin)('GET', `${url}day`);
    expect(byDay.headers['x-cache']).toBe('MISS');
    // One order with two categories still counts as one order for the day.
    expect(byDay.json().rows.at(-1)).toEqual({
      label: day,
      orders: 1,
      units: 3,
      revenueCents: 700,
    });
    expect(byDay.json().totals).toEqual({ orders: 1, units: 3, revenueCents: 700 });

    const cached = await as(app, admin)('GET', `${url}day`);
    expect(cached.headers['x-cache']).toBe('HIT');
    expect(cached.json()).toEqual(byDay.json());

    expect((await as(app, admin)('GET', `${url}category`)).json().rows).toEqual([
      { label: 'Uncategorized', orders: 1, units: 1, revenueCents: 500 },
      { label: 'Stats', orders: 1, units: 2, revenueCents: 200 },
    ]);
  });

  it('works without the cache', async () => {
    const offline = await createTestApp({ CACHE_URL: 'redis://127.0.0.1:1' });
    const response = await as(offline, admin)('GET', '/api/admin/stats/sales');
    await offline.close();
    expect(response.statusCode).toBe(200);
  });
});
