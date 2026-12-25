import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    -- One index per catalog sort. The id is the tie-breaker that makes the cursor exact.
    create index products_newest_idx on products (created_at desc, id desc);
    create index products_price_idx on products (price_cents, id);
    create index products_rating_idx on products (rating_avg desc, id desc);
    create index products_category_newest_idx on products (category_id, created_at desc, id desc);
    create index products_search_idx on products using gin (search);

    create index reviews_product_idx on reviews (product_id, created_at desc, id desc);
    create index orders_user_idx on orders (user_id, created_at desc, id desc);
    create index outbox_pending_idx on outbox (id) where processed_at is null;
  `)
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop index products_newest_idx, products_price_idx, products_rating_idx,
    products_category_newest_idx, products_search_idx, reviews_product_idx, orders_user_idx,
    outbox_pending_idx`.execute(db);
}
