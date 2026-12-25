import { faker } from '@faker-js/faker';
import type { OrderStatus } from '@shop/contracts';
import { type Insertable, sql } from 'kysely';
import { createAuth } from '../../auth.ts';
import { loadConfig } from '../../config.ts';
import { createStorage } from '../../lib/storage.ts';
import { createDb, createPool, type Db } from '../client.ts';
import type { Database } from '../types.ts';
import { uploadPlaceholders } from './images.ts';
import { LINES, TAXONOMY } from './taxonomy.ts';

const PRODUCTS = 100_000;
const USERS = 5_000;
const REVIEWS = 300_000;
const ORDERS = 50_000;
const BATCH = 1_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'password123';

type Row<T extends keyof Database> = Insertable<Database[T]>;

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const pick = <T>(list: readonly T[]): T => list[faker.number.int(list.length - 1)] as T;
// Version 7 ids grow with time, like the ones the database generates.
const idAt = (date: Date) => faker.string.uuid({ version: 7, refDate: date });

async function insertAll<T extends keyof Database>(db: Db, table: T, rows: Row<T>[]) {
  const started = performance.now();
  for (let i = 0; i < rows.length; i += BATCH) {
    await db
      .insertInto(table)
      .values(rows.slice(i, i + BATCH) as never)
      .execute();
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`  ${table}: ${rows.length.toLocaleString('en')} rows in ${seconds}s`);
}

function buildCategories(now: Date) {
  const rows: (Row<'categories'> & { id: string })[] = [];
  const leaves: { id: string; nouns: string[] }[] = [];
  const add = (name: string, parent: { id: string; slug: string } | null) => {
    const slug = parent ? `${parent.slug}-${slugify(name)}` : slugify(name);
    const row = { id: idAt(now), parent_id: parent?.id ?? null, name, slug };
    rows.push(row);
    return row;
  };
  for (const [topName, children] of Object.entries(TAXONOMY)) {
    const top = add(topName, null);
    for (const [name, nouns] of Object.entries(children)) {
      const middle = add(name, top);
      for (const line of LINES) leaves.push({ id: add(`${line} ${name}`, middle).id, nouns });
    }
  }
  return { rows, leaves };
}

async function seed(db: Db, imageKeys: string[], loginUserIds: string[]) {
  const now = new Date();
  const before = (days: number) =>
    new Date(now.getTime() - faker.number.float({ max: days }) * DAY_MS);

  const { rows: categories, leaves } = buildCategories(now);
  await insertAll(db, 'categories', categories);

  const users = Array.from({ length: USERS }, (_, i) => {
    const created = before(730);
    return {
      id: idAt(created),
      name: faker.person.fullName(),
      email: `customer${i + 1}@example.test`,
      emailVerified: true,
      role: 'user',
      created_at: created,
    };
  });
  await insertAll(
    db,
    'user',
    users.map(({ created_at, ...user }) => ({ ...user, createdAt: created_at })),
  );

  // Reviews come first in memory, so products are inserted with their final rating.
  const products = Array.from({ length: PRODUCTS }, (_, i) => {
    const created = before(730);
    const leaf = pick(leaves);
    const noun = pick(leaf.nouns);
    const name = `${faker.commerce.productAdjective()} ${faker.commerce.productMaterial()} ${noun}`;
    return {
      id: idAt(created),
      category_id: leaf.id,
      name,
      slug: `${slugify(name)}-${i + 1}`,
      description: `${faker.commerce.productDescription()} ${faker.lorem.sentence()}`,
      price_cents: faker.number.int({ min: 299, max: 99_999 }),
      stock: faker.datatype.boolean(0.95) ? faker.number.int({ min: 1, max: 500 }) : 0,
      image_key: pick(imageKeys),
      rating_avg: 0,
      rating_count: 0,
      created_at: created,
      updated_at: created,
    };
  });

  const ratingSums = new Map<number, number>();
  const seen = new Set<number>();
  const reviews: Row<'reviews'>[] = [];
  while (reviews.length < REVIEWS) {
    // Squaring favours low indexes: some products get many reviews, most get few.
    const productIndex = Math.floor(faker.number.float({ max: 0.99999 }) ** 2 * PRODUCTS);
    const userIndex = faker.number.int(USERS - 1);
    const pair = productIndex * USERS + userIndex;
    if (seen.has(pair)) continue;
    seen.add(pair);
    const product = products[productIndex] as (typeof products)[number];
    const rating = faker.helpers.weightedArrayElement([
      { value: 5, weight: 45 },
      { value: 4, weight: 30 },
      { value: 3, weight: 13 },
      { value: 2, weight: 7 },
      { value: 1, weight: 5 },
    ]);
    const age = now.getTime() - product.created_at.getTime();
    const created = new Date(now.getTime() - faker.number.float() * age);
    reviews.push({
      id: idAt(created),
      product_id: product.id,
      user_id: (users[userIndex] as (typeof users)[number]).id,
      rating,
      body: faker.lorem.sentences({ min: 1, max: 2 }),
      created_at: created,
    });
    product.rating_count += 1;
    ratingSums.set(productIndex, (ratingSums.get(productIndex) ?? 0) + rating);
  }
  for (const [index, sum] of ratingSums) {
    const product = products[index] as (typeof products)[number];
    product.rating_avg = Math.round((sum / product.rating_count) * 10) / 10;
  }
  await insertAll(db, 'products', products);
  await insertAll(db, 'reviews', reviews);

  const orders: Row<'orders'>[] = [];
  const orderItems: Row<'order_items'>[] = [];
  for (let i = 0; i < ORDERS; i++) {
    const created = before(365);
    const id = idAt(created);
    const chosen = new Set(
      Array.from({ length: faker.number.int({ min: 1, max: 4 }) }, () => pick(products)),
    );
    let total = 0;
    for (const product of chosen) {
      const quantity = faker.number.int({ min: 1, max: 3 });
      total += quantity * product.price_cents;
      orderItems.push({
        order_id: id,
        product_id: product.id,
        quantity,
        unit_price_cents: product.price_cents,
        product_name: product.name,
      });
    }
    const status: OrderStatus = faker.datatype.boolean(0.04) ? 'cancelled' : 'delivered';
    orders.push({
      id,
      // The two login accounts get some history to look at.
      user_id: i < 40 ? (loginUserIds[i % 2] as string) : pick(users).id,
      status,
      total_cents: total,
      idempotency_key: `seed-${i + 1}`,
      created_at: created,
    });
  }
  await insertAll(db, 'orders', orders);
  await insertAll(db, 'order_items', orderItems);
  await sql`insert into order_events (order_id, status, created_at)
    select id, status, created_at from orders order by id`.execute(db);
}

const config = loadConfig();
if (config.NODE_ENV === 'production') throw new Error('Refusing to truncate a production database');

const started = performance.now();
const pool = createPool(config.DATABASE_URL, 2);
const db = createDb(pool);
const storage = createStorage(config);
try {
  faker.seed(20261225);
  console.log('Uploading placeholder images');
  const imageKeys = await uploadPlaceholders(storage);

  console.log('Clearing tables');
  await sql`truncate outbox, order_events, order_items, orders, cart_items, carts, reviews,
    products, categories, "verification", "account", "session", "user" restart identity`.execute(
    db,
  );

  // Through Better Auth, so the password hashes are real.
  const auth = createAuth(pool, config);
  const loginUserIds: string[] = [];
  for (const role of ['admin', 'user']) {
    const { user } = await auth.api.signUpEmail({
      body: {
        email: `${role}@shop.test`,
        password: PASSWORD,
        name: role === 'admin' ? 'Ada Admin' : 'Uma User',
      },
    });
    await db.updateTable('user').set({ role }).where('id', '=', user.id).execute();
    loginUserIds.push(user.id);
  }
  await sql`delete from "session"`.execute(db);

  console.log('Inserting');
  await seed(db, imageKeys, loginUserIds);

  console.log('Refreshing statistics');
  await sql`refresh materialized view sales_daily`.execute(db);
  await sql`vacuum analyze`.execute(db);
  console.log(`Done in ${Math.round((performance.now() - started) / 1000)}s.`);
  console.log(`Sign in with admin@shop.test or user@shop.test, password "${PASSWORD}".`);
} finally {
  storage.destroy();
  await db.destroy();
}
