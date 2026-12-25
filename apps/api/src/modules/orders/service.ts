import type { Order, OrderSummary, Page } from '@shop/contracts';
import type { Db } from '../../db/client.ts';
import { ConflictError, NotFoundError } from '../../lib/errors.ts';
import * as repo from './repository.ts';

export async function checkout(
  db: Db,
  userId: string,
  idempotencyKey: string,
): Promise<{ orderId: string; replayed: boolean }> {
  return db.transaction().execute(async (trx) => {
    // The cart lock makes one user's checkouts take turns. A retry that arrives while the first
    // request is still running waits here, and then finds the finished order below.
    const cart = await repo.lockCart(trx, userId);
    const existing = await repo.findOrderIdByKey(trx, userId, idempotencyKey);
    if (existing) return { orderId: existing, replayed: true };

    const lines = cart ? await repo.findCartLines(trx, cart.id) : [];
    if (!cart || lines.length === 0) throw new ConflictError('empty-cart', 'Your cart is empty');

    // Lines are ordered by product id, so two checkouts lock shared products in the same order
    // and cannot deadlock.
    const items = [];
    for (const line of lines) {
      const product = await repo.takeStock(trx, line.product_id, line.quantity);
      if (!product) {
        throw new ConflictError('out-of-stock', 'Not enough stock for an item in your cart', {
          errors: [{ field: line.product_id, code: 'stock', message: 'not enough stock' }],
        });
      }
      items.push({
        product_id: line.product_id,
        quantity: line.quantity,
        unit_price_cents: product.price_cents,
        product_name: product.name,
      });
    }

    const totalCents = items.reduce((sum, i) => sum + i.unit_price_cents * i.quantity, 0);
    const orderId = await repo.insertOrder(trx, { userId, idempotencyKey, totalCents }, items);
    await repo.insertOrderEvent(trx, orderId, 'pending');
    await repo.enqueue(trx, 'order.created', orderId);
    await repo.emptyCart(trx, cart.id);
    return { orderId, replayed: false };
  });
}

export async function getOrder(db: Db, userId: string, orderId: string): Promise<Order> {
  const order = await repo.findOrder(db, userId, orderId);
  // Someone else's order is also "not found", so ids reveal nothing.
  if (!order) throw new NotFoundError('Order');
  const items = await repo.findOrderItems(db, orderId);
  return {
    id: order.id,
    status: order.status,
    totalCents: order.total_cents,
    createdAt: order.created_at.toISOString(),
    items: items.map((i) => ({
      productId: i.product_id,
      productName: i.product_name,
      quantity: i.quantity,
      unitPriceCents: i.unit_price_cents,
    })),
  };
}

export async function listOrders(
  db: Db,
  userId: string,
  { page, pageSize }: { page: number; pageSize: number },
): Promise<Page<OrderSummary>> {
  const { items, total } = await repo.listOrders(db, userId, page, pageSize);
  return {
    items: items.map((o) => ({
      id: o.id,
      status: o.status,
      totalCents: o.total_cents,
      itemCount: o.item_count ?? 0,
      createdAt: o.created_at.toISOString(),
    })),
    page,
    pageSize,
    total,
  };
}
