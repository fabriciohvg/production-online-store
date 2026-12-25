import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    create table categories (
      id uuid primary key default uuidv7(),
      parent_id uuid references categories (id) on delete restrict,
      name text not null,
      slug text not null unique
    );
    create index categories_parent_idx on categories (parent_id);

    create table products (
      id uuid primary key default uuidv7(),
      category_id uuid references categories (id) on delete set null,
      name text not null,
      slug text not null unique,
      description text not null default '',
      price_cents int not null check (price_cents >= 0),
      stock int not null default 0 check (stock >= 0),
      image_key text,
      rating_avg numeric(2,1) not null default 0,
      rating_count int not null default 0,
      search tsvector generated always as
        (to_tsvector('english'::regconfig, name || ' ' || description)) stored,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table reviews (
      id uuid primary key default uuidv7(),
      product_id uuid not null references products (id) on delete cascade,
      user_id uuid not null references "user" (id) on delete cascade,
      rating smallint not null check (rating between 1 and 5),
      body text not null,
      created_at timestamptz not null default now(),
      unique (product_id, user_id)
    );
    create index reviews_user_idx on reviews (user_id);

    create table carts (
      id uuid primary key default uuidv7(),
      user_id uuid not null unique references "user" (id) on delete cascade,
      version int not null default 0,
      updated_at timestamptz not null default now()
    );
    create table cart_items (
      cart_id uuid not null references carts (id) on delete cascade,
      product_id uuid not null references products (id) on delete cascade,
      quantity int not null check (quantity > 0),
      primary key (cart_id, product_id)
    );
    create index cart_items_product_idx on cart_items (product_id);

    create table orders (
      id uuid primary key default uuidv7(),
      user_id uuid not null references "user" (id) on delete restrict,
      status text not null default 'pending'
        check (status in ('pending','paid','shipped','delivered','cancelled')),
      total_cents int not null check (total_cents >= 0),
      idempotency_key text not null,
      created_at timestamptz not null default now(),
      unique (user_id, idempotency_key)
    );
    -- No foreign key on product_id: an order must outlive the product it copied.
    create table order_items (
      order_id uuid not null references orders (id) on delete cascade,
      product_id uuid not null,
      quantity int not null check (quantity > 0),
      unit_price_cents int not null check (unit_price_cents >= 0),
      product_name text not null,
      primary key (order_id, product_id)
    );

    -- One row per status change. Its id is the SSE event id, so a client can resume.
    create table order_events (
      id bigserial primary key,
      order_id uuid not null references orders (id) on delete cascade,
      status text not null,
      created_at timestamptz not null default now()
    );
    create index order_events_order_idx on order_events (order_id, id);

    -- available_at schedules delayed steps, so the worker never sleeps inside a transaction.
    create table outbox (
      id bigserial primary key,
      topic text not null,
      payload jsonb not null,
      created_at timestamptz not null default now(),
      available_at timestamptz not null default now(),
      attempts int not null default 0,
      last_error text,
      processed_at timestamptz
    );
  `)
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`drop table outbox, order_events, order_items, orders, cart_items, carts,
    reviews, products, categories`.execute(db);
}
