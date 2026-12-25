import type { Cart, CartItem } from '@shop/contracts';
import type { Transaction } from 'kysely';
import type { Db } from '../../db/client.ts';
import type { Database } from '../../db/types.ts';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors.ts';
import type { Storage } from '../../lib/storage.ts';
import * as repo from './repository.ts';

export async function getCart(db: Db, storage: Storage, userId: string): Promise<Cart> {
  const rows = await repo.findCart(db, userId);
  const items: CartItem[] = rows.flatMap((r) =>
    r.id === null
      ? [] // an empty cart is one row of nulls from the left join
      : [
          {
            productId: r.id,
            name: r.name as string,
            slug: r.slug as string,
            priceCents: r.price_cents as number,
            stock: r.stock as number,
            imageUrl: r.image_key && storage.publicUrl(r.image_key),
            quantity: r.quantity as number,
          },
        ],
  );
  return {
    version: rows[0]?.version ?? 0,
    items,
    totalCents: items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0),
  };
}

class StaleCart extends Error {}

/** Runs a change only if the client saw the latest cart; otherwise answers 409 with that cart. */
async function changeCart(
  db: Db,
  storage: Storage,
  userId: string,
  expectedVersion: number,
  change: (trx: Transaction<Database>, cartId: string) => Promise<void>,
): Promise<Cart> {
  try {
    await db.transaction().execute(async (trx) => {
      await repo.ensureCart(trx, userId);
      const cartId = await repo.bumpVersion(trx, userId, expectedVersion);
      if (!cartId) throw new StaleCart();
      await change(trx, cartId);
    });
  } catch (error) {
    if (error instanceof StaleCart) {
      throw new ConflictError('stale-cart', 'Your cart was changed somewhere else', {
        current: await getCart(db, storage, userId),
      });
    }
    throw error;
  }
  return getCart(db, storage, userId);
}

export function setCartItem(
  db: Db,
  storage: Storage,
  userId: string,
  productId: string,
  input: { quantity: number; expectedVersion: number },
): Promise<Cart> {
  return changeCart(db, storage, userId, input.expectedVersion, async (trx, cartId) => {
    const product = await repo.findStock(trx, productId);
    if (!product) throw new NotFoundError('Product');
    // Only a courtesy check. Checkout is what guarantees the stock.
    if (input.quantity > product.stock) {
      throw new ValidationError([
        { field: 'quantity', code: 'stock', message: `only ${product.stock} in stock` },
      ]);
    }
    await repo.setItem(trx, cartId, productId, input.quantity);
  });
}

export function removeCartItem(
  db: Db,
  storage: Storage,
  userId: string,
  productId: string,
  expectedVersion: number,
): Promise<Cart> {
  return changeCart(db, storage, userId, expectedVersion, (trx, cartId) =>
    repo.removeItem(trx, cartId, productId),
  );
}
