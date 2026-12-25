import { sql, type Transaction } from 'kysely';
import type { Db } from '../../db/client.ts';
import type { Database } from '../../db/types.ts';

type Trx = Transaction<Database>;

export async function findCart(db: Db, userId: string) {
  // One statement, so the version and the items come from the same snapshot.
  return db
    .selectFrom('carts as c')
    .leftJoin('cart_items as i', 'i.cart_id', 'c.id')
    .leftJoin('products as p', 'p.id', 'i.product_id')
    .select([
      'c.version',
      'i.quantity',
      'p.id',
      'p.name',
      'p.slug',
      'p.price_cents',
      'p.stock',
      'p.image_key',
    ])
    .where('c.user_id', '=', userId)
    .orderBy('p.name')
    .orderBy('p.id')
    .execute();
}

export async function ensureCart(trx: Trx, userId: string) {
  await trx
    .insertInto('carts')
    .values({ user_id: userId })
    .onConflict((oc) => oc.column('user_id').doNothing())
    .execute();
}

/** Returns the cart id, or undefined when somebody else changed the cart first. */
export async function bumpVersion(trx: Trx, userId: string, expectedVersion: number) {
  const row = await trx
    .updateTable('carts')
    .set({ version: sql`version + 1`, updated_at: sql`now()` })
    .where('user_id', '=', userId)
    .where('version', '=', expectedVersion)
    .returning('id')
    .executeTakeFirst();
  return row?.id;
}

export async function findStock(trx: Trx, productId: string) {
  return trx.selectFrom('products').select('stock').where('id', '=', productId).executeTakeFirst();
}

export async function setItem(trx: Trx, cartId: string, productId: string, quantity: number) {
  await trx
    .insertInto('cart_items')
    .values({ cart_id: cartId, product_id: productId, quantity })
    .onConflict((oc) => oc.columns(['cart_id', 'product_id']).doUpdateSet({ quantity }))
    .execute();
}

export async function removeItem(trx: Trx, cartId: string, productId: string) {
  await trx
    .deleteFrom('cart_items')
    .where('cart_id', '=', cartId)
    .where('product_id', '=', productId)
    .execute();
}
