import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  // Two grouping sets in one view: '*' rows are day totals, the others are per top-level
  // category. An order with items in two categories counts once in '*' and once in each category.
  await sql
    .raw(`
    create materialized view sales_daily as
    with recursive roots as (
      select id, id as root_id, name as root_name from categories where parent_id is null
      union all
      select c.id, r.root_id, r.root_name
      from categories c join roots r on c.parent_id = r.id
    ), lines as (
      select date_trunc('day', o.created_at at time zone 'UTC')::date as day,
             o.id as order_id,
             coalesce(r.root_id::text, 'none') as category_key,
             coalesce(r.root_name, 'Uncategorized') as category_name,
             i.quantity,
             i.quantity::bigint * i.unit_price_cents as line_cents
      from orders o
      join order_items i on i.order_id = o.id
      left join products p on p.id = i.product_id
      left join roots r on r.id = p.category_id
      where o.status in ('paid', 'shipped', 'delivered')
    )
    select day,
           coalesce(category_key, '*') as category_key,
           coalesce(category_name, 'All') as category_name,
           count(distinct order_id)::int as orders,
           sum(quantity)::int as units,
           sum(line_cents)::bigint as revenue_cents
    from lines
    group by grouping sets ((day), (day, category_key, category_name));

    -- refresh ... concurrently needs a unique index
    create unique index sales_daily_key on sales_daily (day, category_key);
  `)
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop materialized view sales_daily`.execute(db);
}
