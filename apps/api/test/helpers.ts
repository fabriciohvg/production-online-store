import { randomUUID } from 'node:crypto';
import type { InjectOptions } from 'fastify';
import { buildApp } from '../src/app.ts';
import { type Config, loadConfig } from '../src/config.ts';

export async function createTestApp(overrides: Partial<Config> = {}) {
  const app = await buildApp({
    ...loadConfig(),
    AUTH_RATE_LIMIT_PER_MINUTE: 1000,
    CHECKOUT_RATE_LIMIT_PER_MINUTE: 1000,
    ...overrides,
  });
  await app.ready();
  return app;
}
export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

export interface TestUser {
  id: string;
  cookie: string;
}

export async function createUser(app: TestApp, role: 'user' | 'admin' = 'user'): Promise<TestUser> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: { origin: app.config.APP_ORIGIN },
    payload: { name: 'Test User', email: `${randomUUID()}@example.test`, password: 'password123' },
  });
  if (response.statusCode !== 200) throw new Error(`Sign-up failed: ${response.body}`);
  const { id } = response.json().user;
  if (role === 'admin') {
    await app.db.updateTable('user').set({ role }).where('id', '=', id).execute();
  }
  return {
    id,
    cookie: response.cookies.map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join('; '),
  };
}

export async function createProduct(
  app: TestApp,
  values: Partial<{
    name: string;
    description: string;
    price_cents: number;
    stock: number;
    category_id: string;
    created_at: string;
  }> = {},
) {
  return app.db
    .insertInto('products')
    .values({
      name: 'Test product',
      slug: `test-${randomUUID()}`,
      description: '',
      price_cents: 1000,
      stock: 10,
      ...values,
    })
    .returning(['id', 'slug', 'name', 'price_cents'])
    .executeTakeFirstOrThrow();
}

export function as(app: TestApp, user: TestUser) {
  return (method: InjectOptions['method'], url: string, payload?: object, headers = {}) =>
    app.inject({
      method: method as 'GET',
      url,
      headers: { cookie: user.cookie, ...headers },
      ...(payload && { payload }),
    });
}

export async function addToCart(
  app: TestApp,
  user: TestUser,
  productId: string,
  quantity = 1,
  expectedVersion = 0,
) {
  const response = await as(app, user)('PUT', `/api/cart/items/${productId}`, {
    quantity,
    expectedVersion,
  });
  if (response.statusCode !== 200) throw new Error(`Add to cart failed: ${response.body}`);
}
