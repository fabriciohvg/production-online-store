import type { OrderStatus } from '@shop/contracts';
import type { ColumnType, Generated } from 'kysely';

type CreatedAt = ColumnType<Date, Date | string | undefined, never>;
type Updatable = ColumnType<Date, Date | string | undefined, Date | string>;

export interface Database {
  user: {
    id: Generated<string>;
    name: string;
    email: string;
    emailVerified: boolean;
    createdAt: CreatedAt;
    role: string | null;
  };
  categories: { id: Generated<string>; parent_id: string | null; name: string; slug: string };
  products: {
    id: Generated<string>;
    category_id: string | null;
    name: string;
    slug: string;
    description: string;
    price_cents: number;
    stock: number;
    image_key: string | null;
    rating_avg: Generated<number>;
    rating_count: Generated<number>;
    search: ColumnType<string, never, never>;
    created_at: CreatedAt;
    updated_at: Updatable;
  };
  reviews: {
    id: Generated<string>;
    product_id: string;
    user_id: string;
    rating: number;
    body: string;
    created_at: CreatedAt;
  };
  carts: {
    id: Generated<string>;
    user_id: string;
    version: Generated<number>;
    updated_at: Updatable;
  };
  cart_items: { cart_id: string; product_id: string; quantity: number };
  orders: {
    id: Generated<string>;
    user_id: string;
    status: Generated<OrderStatus>;
    total_cents: number;
    idempotency_key: string;
    created_at: CreatedAt;
  };
  order_items: {
    order_id: string;
    product_id: string;
    quantity: number;
    unit_price_cents: number;
    product_name: string;
  };
  order_events: {
    id: Generated<number>;
    order_id: string;
    status: OrderStatus;
    created_at: CreatedAt;
  };
  outbox: {
    id: Generated<number>;
    topic: string;
    payload: ColumnType<{ orderId: string }, string, string>;
    created_at: CreatedAt;
    available_at: Updatable;
    attempts: Generated<number>;
    last_error: string | null;
    processed_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  };
  sales_daily: {
    day: string;
    category_key: string;
    category_name: string;
    orders: number;
    units: number;
    revenue_cents: number;
  };
}
