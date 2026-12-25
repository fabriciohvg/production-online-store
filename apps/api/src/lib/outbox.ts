import type { OrderStatus } from '@shop/contracts';
import { sql, type Transaction } from 'kysely';
import type { Db } from '../db/client.ts';
import type { Database } from '../db/types.ts';
import { enqueue, insertOrderEvent } from '../modules/orders/repository.ts';
import { ORDER_CHANNEL } from '../plugins/order-events.ts';

const BATCH_SIZE = 10;
const MAX_ATTEMPTS = 5;

/** Each topic moves an order one step and schedules the next one. */
const STEPS: Record<string, { from: OrderStatus; to: OrderStatus; next?: string }> = {
  'order.created': { from: 'pending', to: 'paid', next: 'order.paid' },
  'order.paid': { from: 'paid', to: 'shipped', next: 'order.shipped' },
  'order.shipped': { from: 'shipped', to: 'delivered' },
};

async function handle(
  trx: Transaction<Database>,
  topic: string,
  orderId: string,
  stepDelayMs: number,
): Promise<void> {
  const step = STEPS[topic];
  if (!step) throw new Error(`No handler for topic "${topic}"`);
  const moved = await trx
    .updateTable('orders')
    .set({ status: step.to })
    .where('id', '=', orderId)
    .where('status', '=', step.from)
    .returning('id')
    .executeTakeFirst();
  if (!moved) return; // already moved on or cancelled: a repeated message changes nothing

  await insertOrderEvent(trx, orderId, step.to);
  if (step.next) await enqueue(trx, step.next, orderId, stepDelayMs);
  // Postgres delivers this on commit, so listeners always find the new row.
  await sql`select pg_notify(${ORDER_CHANNEL}, ${orderId})`.execute(trx);
}

/** Processes one batch and returns how many messages it claimed. */
export async function processOutbox(
  db: Db,
  stepDelayMs: number,
  onError: (error: unknown, messageId: number) => void,
): Promise<number> {
  return db.transaction().execute(async (trx) => {
    // SKIP LOCKED lets several workers share the table without waiting for each other.
    const messages = await trx
      .selectFrom('outbox')
      .select(['id', 'topic', 'payload', 'attempts'])
      .where('processed_at', 'is', null)
      .where('available_at', '<=', sql<Date>`now()`)
      .orderBy('id')
      .limit(BATCH_SIZE)
      .forUpdate()
      .skipLocked()
      .execute();

    for (const message of messages) {
      // The savepoint undoes one failed message and keeps the rest of the batch.
      await sql`savepoint message`.execute(trx);
      try {
        await handle(trx, message.topic, message.payload.orderId, stepDelayMs);
        await trx
          .updateTable('outbox')
          .set({ processed_at: sql`now()` })
          .where('id', '=', message.id)
          .execute();
      } catch (error) {
        await sql`rollback to savepoint message`.execute(trx);
        onError(error, message.id);
        const attempts = message.attempts + 1;
        await trx
          .updateTable('outbox')
          .set({
            attempts,
            last_error: String(error),
            // Wait longer after each failure; 'infinity' parks it for a human to look at.
            available_at:
              attempts >= MAX_ATTEMPTS
                ? sql`'infinity'`
                : sql`now() + ${2 ** attempts} * interval '1 second'`,
          })
          .where('id', '=', message.id)
          .execute();
      }
    }
    return messages.length;
  });
}

const REFRESH_LOCK = 7_001;

/** Only one worker refreshes at a time. CONCURRENTLY keeps the view readable meanwhile. */
export async function refreshSalesStats(db: Db): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const { rows } = await sql<{ locked: boolean }>`
      select pg_try_advisory_xact_lock(${REFRESH_LOCK}) as locked`.execute(trx);
    if (rows[0]?.locked) {
      await sql`refresh materialized view concurrently sales_daily`.execute(trx);
    }
  });
}
