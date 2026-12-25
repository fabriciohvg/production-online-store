import type { ProductSort } from '@shop/contracts';
import { type RawBuilder, sql } from 'kysely';
import type { Db } from '../../db/client.ts';
import type { Cursor } from '../../lib/cursor.ts';

interface SortRule {
  column: RawBuilder<unknown>;
  direction: RawBuilder<unknown>;
  comparison: RawBuilder<unknown>;
  cast: RawBuilder<unknown>;
  valuePattern: RegExp;
}

const ascending = { direction: sql`asc`, comparison: sql`>` };
const descending = { direction: sql`desc`, comparison: sql`<` };

/** The whitelist: request text picks a key here and never reaches the SQL itself. */
export const SORT_RULES: Record<ProductSort, SortRule> = {
  newest: {
    column: sql`p.created_at`,
    ...descending,
    cast: sql`timestamptz`,
    valuePattern: /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?\+\d\d(:\d\d)?$/,
  },
  price_asc: {
    column: sql`p.price_cents`,
    ...ascending,
    cast: sql`int`,
    valuePattern: /^\d{1,9}$/,
  },
  price_desc: {
    column: sql`p.price_cents`,
    ...descending,
    cast: sql`int`,
    valuePattern: /^\d{1,9}$/,
  },
  rating: {
    column: sql`p.rating_avg`,
    ...descending,
    cast: sql`numeric`,
    valuePattern: /^\d(\.\d)?$/,
  },
};

export interface ProductFilters {
  q?: string | undefined;
  categoryIds?: string[] | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
}

export interface ProductRow {
  id: string;
  name: string;
  slug: string;
  price_cents: number;
  stock: number;
  image_key: string | null;
  rating_avg: number;
  rating_count: number;
}

/** Kept separate from its execution so the explain script and the tests can inspect the plan. */
export function productPageQuery(
  filters: ProductFilters,
  sort: ProductSort,
  cursor: Cursor | null,
  limit: number,
) {
  const rule = SORT_RULES[sort];
  const where: RawBuilder<unknown>[] = [sql`true`];
  if (filters.q) where.push(sql`p.search @@ websearch_to_tsquery('english', ${filters.q})`);
  if (filters.categoryIds) where.push(sql`p.category_id = any(${filters.categoryIds}::uuid[])`);
  if (filters.minPrice !== undefined) where.push(sql`p.price_cents >= ${filters.minPrice}`);
  if (filters.maxPrice !== undefined) where.push(sql`p.price_cents <= ${filters.maxPrice}`);
  if (cursor) {
    where.push(
      sql`(${rule.column}, p.id) ${rule.comparison} (${cursor.value}::${rule.cast}, ${cursor.id}::uuid)`,
    );
  }
  // sort_value stays text: a JS Date would drop the microseconds and skip or repeat rows.
  return sql<ProductRow & { sort_value: string }>`
    select p.id, p.name, p.slug, p.price_cents, p.stock, p.image_key, p.rating_avg, p.rating_count,
           ${rule.column}::text as sort_value
    from products p
    where ${sql.join(where, sql` and `)}
    order by ${rule.column} ${rule.direction}, p.id ${rule.direction}
    limit ${limit}`;
}

export async function findProductBySlug(db: Db, slug: string) {
  return db
    .selectFrom('products as p')
    .leftJoin('categories as c', 'c.id', 'p.category_id')
    .select([
      'p.id',
      'p.name',
      'p.slug',
      'p.description',
      'p.price_cents',
      'p.stock',
      'p.image_key',
      'p.rating_avg',
      'p.rating_count',
      'p.created_at',
      'c.id as category_id',
      'c.name as category_name',
      'c.slug as category_slug',
    ])
    .where('p.slug', '=', slug)
    .executeTakeFirst();
}

export async function listCategories(db: Db) {
  const { rows } = await sql<{
    id: string;
    parentId: string | null;
    name: string;
    slug: string;
    depth: number;
  }>`
    with recursive tree as (
      select id, parent_id, name, slug, 0 as depth, array[name] as path
      from categories where parent_id is null
      union all
      select c.id, c.parent_id, c.name, c.slug, t.depth + 1, t.path || c.name
      from categories c join tree t on c.parent_id = t.id
    )
    select id, parent_id as "parentId", name, slug, depth from tree order by path`.execute(db);
  return rows;
}

/** The category and everything below it. */
export async function findCategoryIds(db: Db, slug: string): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    with recursive tree as (
      select id from categories where slug = ${slug}
      union all
      select c.id from categories c join tree t on c.parent_id = t.id
    )
    select id from tree`.execute(db);
  return rows.map((r) => r.id);
}
