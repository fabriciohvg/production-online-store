import type { AdminProductSort, UpdateProduct } from '@shop/contracts';
import { sql } from 'kysely';
import type { Db } from '../../db/client.ts';

const SORT_COLUMNS = {
  name: 'name',
  priceCents: 'price_cents',
  stock: 'stock',
  createdAt: 'created_at',
} as const;

const COLUMNS = [
  'id',
  'category_id',
  'name',
  'slug',
  'description',
  'price_cents',
  'stock',
  'image_key',
  'rating_avg',
  'rating_count',
  'created_at',
  'updated_at',
] as const;

export async function listProducts(
  db: Db,
  {
    page,
    pageSize,
    sort,
    q,
  }: { page: number; pageSize: number; sort: AdminProductSort; q?: string | undefined },
) {
  const direction = sort.startsWith('-') ? 'desc' : 'asc';
  const column = SORT_COLUMNS[sort.replace('-', '') as keyof typeof SORT_COLUMNS];
  const base = db
    .selectFrom('products')
    .$if(!!q, (qb) => qb.where(sql<boolean>`search @@ websearch_to_tsquery('english', ${q})`));
  const [items, { total }] = await Promise.all([
    base
      .select(COLUMNS)
      .orderBy(column, direction)
      .orderBy('id', direction)
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute(),
    base.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow(),
  ]);
  return { items, total };
}

export async function findProduct(db: Db, id: string) {
  return db.selectFrom('products').select(COLUMNS).where('id', '=', id).executeTakeFirst();
}

function toRow(input: UpdateProduct) {
  return {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.slug !== undefined && { slug: input.slug }),
    ...(input.description !== undefined && { description: input.description }),
    ...(input.priceCents !== undefined && { price_cents: input.priceCents }),
    ...(input.stock !== undefined && { stock: input.stock }),
    ...(input.categoryId !== undefined && { category_id: input.categoryId }),
    ...(input.imageKey !== undefined && { image_key: input.imageKey }),
  };
}

export async function insertProduct(
  db: Db,
  input: UpdateProduct &
    Required<Pick<UpdateProduct, 'name' | 'slug' | 'description' | 'priceCents' | 'stock'>>,
) {
  return db
    .insertInto('products')
    .values({
      ...toRow(input),
      name: input.name,
      slug: input.slug,
      description: input.description,
      price_cents: input.priceCents,
      stock: input.stock,
    })
    .returning(COLUMNS)
    .executeTakeFirstOrThrow();
}

export async function updateProduct(db: Db, id: string, input: UpdateProduct) {
  return db
    .updateTable('products')
    .set({ ...toRow(input), updated_at: sql`now()` })
    .where('id', '=', id)
    .returning(COLUMNS)
    .executeTakeFirst();
}

export async function deleteProduct(db: Db, id: string): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    // The cascade removes cart lines, so those carts get a new version too. Carts are locked
    // before the product, the same order checkout uses.
    await sql`update carts set version = version + 1, updated_at = now()
      where id in (select cart_id from cart_items where product_id = ${id})`.execute(trx);
    const result = await trx.deleteFrom('products').where('id', '=', id).executeTakeFirst();
    return result.numDeletedRows > 0n;
  });
}

export async function salesByDay(db: Db, from: string, to: string) {
  const { rows } = await sql<{ label: string; orders: number; units: number; revenue: number }>`
    select d::date::text as label,
           coalesce(s.orders, 0) as orders,
           coalesce(s.units, 0) as units,
           coalesce(s.revenue_cents, 0) as revenue
    from generate_series(${from}::timestamp, ${to}::timestamp, interval '1 day') d
    left join sales_daily s on s.day = d::date and s.category_key = '*'
    order by d`.execute(db);
  return rows;
}

export async function salesByCategory(db: Db, from: string, to: string) {
  const { rows } = await sql<{ label: string; orders: number; units: number; revenue: number }>`
    select category_name as label, sum(orders)::int as orders, sum(units)::int as units,
           sum(revenue_cents)::bigint as revenue
    from sales_daily
    where day between ${from}::date and ${to}::date and category_key <> '*'
    group by category_key, category_name
    order by revenue desc, label`.execute(db);
  return rows;
}

export async function salesTotals(db: Db, from: string, to: string) {
  const { rows } = await sql<{ orders: number; units: number; revenue: number }>`
    select coalesce(sum(orders), 0)::int as orders, coalesce(sum(units), 0)::int as units,
           coalesce(sum(revenue_cents), 0)::bigint as revenue
    from sales_daily
    where day between ${from}::date and ${to}::date and category_key = '*'`.execute(db);
  return rows[0] as { orders: number; units: number; revenue: number };
}
