import type { CreateReview, Page, Review } from '@shop/contracts';
import type { Db } from '../../db/client.ts';
import { ConflictError, isUniqueViolation, NotFoundError } from '../../lib/errors.ts';
import type { CurrentUser } from '../../plugins/auth.ts';
import * as repo from './repository.ts';

export async function listReviews(
  db: Db,
  productId: string,
  { page, pageSize }: { page: number; pageSize: number },
): Promise<Page<Review>> {
  const { items, total } = await repo.listReviews(db, productId, page, pageSize);
  return {
    items: items.map((r) => ({
      id: r.id,
      rating: r.rating,
      body: r.body,
      authorName: r.author_name,
      createdAt: r.created_at.toISOString(),
    })),
    page,
    pageSize,
    total,
  };
}

export async function createReview(
  db: Db,
  user: CurrentUser,
  productId: string,
  input: CreateReview,
): Promise<Review> {
  try {
    return await db.transaction().execute(async (trx) => {
      // The lock makes concurrent reviews take turns, so the stored average misses none of them.
      if (!(await repo.lockProduct(trx, productId))) throw new NotFoundError('Product');
      const row = await repo.insertReview(trx, productId, user.id, input);
      await repo.refreshRating(trx, productId);
      return {
        id: row.id,
        rating: row.rating,
        body: row.body,
        authorName: user.name,
        createdAt: row.created_at.toISOString(),
      };
    });
  } catch (error) {
    if (isUniqueViolation(error, 'reviews_product_id_user_id_key')) {
      throw new ConflictError('already-reviewed', 'You have already reviewed this product');
    }
    throw error;
  }
}
