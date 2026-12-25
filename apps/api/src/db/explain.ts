import { type RawBuilder, sql } from 'kysely';
import { productPageQuery } from '../modules/catalog/repository.ts';
import { createDb, createPool } from './client.ts';

/** Prints the plans behind phases 2 and 3. Run it after the seed. */
const PAGE = 4000;
const PAGE_SIZE = 24;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const db = createDb(createPool(url, 1));

async function show(title: string, query: RawBuilder<unknown>) {
  const explain = sql<{ 'QUERY PLAN': string }>`explain (analyze, buffers) ${query}`;
  await explain.execute(db); // warm the cache, so both variants are compared fairly
  const { rows } = await explain.execute(db);
  console.log(`\n## ${title}\n\n${rows.map((r) => r['QUERY PLAN']).join('\n')}`);
}

try {
  const offset = (PAGE - 1) * PAGE_SIZE;
  await show(
    `Offset pagination, page ${PAGE}`,
    sql`select p.id, p.name, p.slug, p.price_cents, p.stock, p.image_key, p.rating_avg, p.rating_count
        from products p order by p.created_at desc, p.id desc
        limit ${PAGE_SIZE} offset ${offset}`,
  );

  const { rows } = await sql<{ id: string; value: string }>`
    select id, created_at::text as value from products
    order by created_at desc, id desc limit 1 offset ${offset - 1}`.execute(db);
  const cursor = rows[0];
  if (!cursor) throw new Error('Not enough products. Run the seed first.');
  await show('Cursor pagination, same rows', productPageQuery({}, 'newest', cursor, PAGE_SIZE + 1));

  await show(
    'Full-text search',
    productPageQuery({ q: 'bamboo tent' }, 'newest', null, PAGE_SIZE + 1),
  );
} finally {
  await db.destroy();
}
