import type { ProductDetail, ProductList, ProductListQuery, ProductSummary } from '@shop/contracts';
import type { Db } from '../../db/client.ts';
import { decodeCursor, encodeCursor } from '../../lib/cursor.ts';
import { NotFoundError } from '../../lib/errors.ts';
import type { Storage } from '../../lib/storage.ts';
import * as repo from './repository.ts';

export function toProductSummary(row: repo.ProductRow, storage: Storage): ProductSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    priceCents: row.price_cents,
    stock: row.stock,
    imageUrl: row.image_key && storage.publicUrl(row.image_key),
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
  };
}

export async function listProducts(
  db: Db,
  storage: Storage,
  query: ProductListQuery,
): Promise<ProductList> {
  const { sort, limit } = query;
  const cursor = query.cursor
    ? decodeCursor(sort, repo.SORT_RULES[sort].valuePattern, query.cursor)
    : null;
  const filters: repo.ProductFilters = {
    q: query.q?.trim(),
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    categoryIds: query.category ? await repo.findCategoryIds(db, query.category) : undefined,
  };

  // One extra row answers "is there a next page?" without a count.
  const { rows } = await repo.productPageQuery(filters, sort, cursor, limit + 1).execute(db);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => toProductSummary(row, storage)),
    nextCursor:
      rows.length > limit && last
        ? encodeCursor(sort, { value: last.sort_value, id: last.id })
        : null,
  };
}

export async function getProduct(db: Db, storage: Storage, slug: string): Promise<ProductDetail> {
  const row = await repo.findProductBySlug(db, slug);
  if (!row) throw new NotFoundError('Product');
  return {
    ...toProductSummary(row, storage),
    description: row.description,
    createdAt: row.created_at.toISOString(),
    category:
      row.category_id && row.category_name && row.category_slug
        ? { id: row.category_id, name: row.category_name, slug: row.category_slug }
        : null,
  };
}
