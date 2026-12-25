import type { CreateReview } from '@shop/contracts';
import { sql, type Transaction } from 'kysely';
import type { Db } from '../../db/client.ts';
import type { Database } from '../../db/types.ts';

export async function listReviews(db: Db, productId: string, page: number, pageSize: number) {
  const [items, { total }] = await Promise.all([
    db
      .selectFrom('reviews as r')
      .innerJoin('user as u', 'u.id', 'r.user_id')
      .select(['r.id', 'r.rating', 'r.body', 'r.created_at', 'u.name as author_name'])
      .where('r.product_id', '=', productId)
      .orderBy('r.created_at', 'desc')
      .orderBy('r.id', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute(),
    db
      .selectFrom('reviews')
      .select((eb) => eb.fn.countAll<number>().as('total'))
      .where('product_id', '=', productId)
      .executeTakeFirstOrThrow(),
  ]);
  return { items, total };
}

export async function lockProduct(trx: Transaction<Database>, productId: string): Promise<boolean> {
  const row = await trx
    .selectFrom('products')
    .select('id')
    .where('id', '=', productId)
    .forUpdate()
    .executeTakeFirst();
  return row !== undefined;
}

export async function insertReview(
  trx: Transaction<Database>,
  productId: string,
  userId: string,
  review: CreateReview,
) {
  return trx
    .insertInto('reviews')
    .values({ product_id: productId, user_id: userId, ...review })
    .returning(['id', 'rating', 'body', 'created_at'])
    .executeTakeFirstOrThrow();
}

export async function refreshRating(trx: Transaction<Database>, productId: string) {
  await sql`
    update products p set rating_avg = r.average, rating_count = r.total
    from (select round(avg(rating), 1) as average, count(*)::int as total
          from reviews where product_id = ${productId}) r
    where p.id = ${productId}`.execute(trx);
}
