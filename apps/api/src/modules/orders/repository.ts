import type { OrderStatus } from '@shop/contracts';
import { sql, type Transaction } from 'kysely';
import type { Db } from '../../db/client.ts';
import type { Database } from '../../db/types.ts';

type Trx = Transaction<Database>;

export async function lockCart(trx: Trx, userId: string) {
  return trx
    .selectFrom('carts')
    .select('id')
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst();
}

export async function findOrderIdByKey(trx: Trx, userId: string, idempotencyKey: string) {
  const row = await trx
    .selectFrom('orders')
    .select('id')
    .where('user_id', '=', userId)
    .where('idempotency_key', '=', idempotencyKey)
    .executeTakeFirst();
  return row?.id;
}

export async function findCartLines(trx: Trx, cartId: string) {
  return trx
    .selectFrom('cart_items')
    .select(['product_id', 'quantity'])
    .where('cart_id', '=', cartId)
    .orderBy('product_id')
    .execute();
}

/** Returns undefined, and changes nothing, when there is not enough stock. */
export async function takeStock(trx: Trx, productId: string, quantity: number) {
  return trx
    .updateTable('products')
    .set({ stock: sql`stock - ${quantity}` })
    .where('id', '=', productId)
    .where('stock', '>=', quantity)
    .returning(['price_cents', 'name'])
    .executeTakeFirst();
}

export async function insertOrder(
  trx: Trx,
  order: { userId: string; idempotencyKey: string; totalCents: number },
  items: { product_id: string; quantity: number; unit_price_cents: number; product_name: string }[],
): Promise<string> {
  const { id } = await trx
    .insertInto('orders')
    .values({
      user_id: order.userId,
      idempotency_key: order.idempotencyKey,
      total_cents: order.totalCents,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .insertInto('order_items')
    .values(items.map((item) => ({ ...item, order_id: id })))
    .execute();
  return id;
}

export async function insertOrderEvent(trx: Trx, orderId: string, status: OrderStatus) {
  await trx.insertInto('order_events').values({ order_id: orderId, status }).execute();
}

export async function enqueue(trx: Trx, topic: string, orderId: string, delayMs = 0) {
  await trx
    .insertInto('outbox')
    .values({
      topic,
      payload: JSON.stringify({ orderId }),
      available_at: sql`now() + ${delayMs} * interval '1 millisecond'`,
    })
    .execute();
}

export async function emptyCart(trx: Trx, cartId: string) {
  await trx.deleteFrom('cart_items').where('cart_id', '=', cartId).execute();
  await trx
    .updateTable('carts')
    .set({ version: sql`version + 1`, updated_at: sql`now()` })
    .where('id', '=', cartId)
    .execute();
}

export async function listOrders(db: Db, userId: string, page: number, pageSize: number) {
  const [items, { total }] = await Promise.all([
    db
      .selectFrom('orders as o')
      .select((eb) => [
        'o.id',
        'o.status',
        'o.total_cents',
        'o.created_at',
        eb
          .selectFrom('order_items as i')
          .select(sql<number>`coalesce(sum(i.quantity), 0)::int`.as('n'))
          .whereRef('i.order_id', '=', 'o.id')
          .as('item_count'),
      ])
      .where('o.user_id', '=', userId)
      .orderBy('o.created_at', 'desc')
      .orderBy('o.id', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute(),
    db
      .selectFrom('orders')
      .select((eb) => eb.fn.countAll<number>().as('total'))
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow(),
  ]);
  return { items, total };
}

export async function findOrder(db: Db, userId: string, orderId: string) {
  return db
    .selectFrom('orders')
    .select(['id', 'status', 'total_cents', 'created_at'])
    .where('id', '=', orderId)
    .where('user_id', '=', userId)
    .executeTakeFirst();
}

export async function findOrderItems(db: Db, orderId: string) {
  return db
    .selectFrom('order_items')
    .select(['product_id', 'product_name', 'quantity', 'unit_price_cents'])
    .where('order_id', '=', orderId)
    .orderBy('product_name')
    .execute();
}

export async function findEventsAfter(db: Db, orderId: string, afterId: number) {
  return db
    .selectFrom('order_events')
    .select(['id', 'status', 'created_at'])
    .where('order_id', '=', orderId)
    .where('id', '>', afterId)
    .orderBy('id')
    .execute();
}
