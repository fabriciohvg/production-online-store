import type {
  AdminProduct,
  AdminProductSort,
  CreateProduct,
  Page,
  SalesStats,
  UpdateProduct,
} from '@shop/contracts';
import type { Db } from '../../db/client.ts';
import { isUniqueViolation, NotFoundError, ValidationError } from '../../lib/errors.ts';
import type { Storage } from '../../lib/storage.ts';
import type { Cache } from '../../plugins/cache.ts';
import { toProductSummary } from '../catalog/service.ts';
import { assertUploadedImage } from '../uploads/service.ts';
import * as repo from './repository.ts';

type Row = NonNullable<Awaited<ReturnType<typeof repo.findProduct>>>;

function toAdminProduct(row: Row, storage: Storage): AdminProduct {
  return {
    ...toProductSummary(row, storage),
    description: row.description,
    categoryId: row.category_id,
    imageKey: row.image_key,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** Database constraints find these problems, but the form needs them per field. */
function asFieldError(error: unknown): unknown {
  if (isUniqueViolation(error, 'products_slug_key')) {
    return new ValidationError([{ field: 'slug', code: 'unique', message: 'is already in use' }]);
  }
  if ((error as { constraint?: string }).constraint === 'products_category_id_fkey') {
    return new ValidationError([
      { field: 'categoryId', code: 'exists', message: 'does not exist' },
    ]);
  }
  return error;
}

export async function listProducts(
  db: Db,
  storage: Storage,
  query: { page: number; pageSize: number; sort: AdminProductSort; q?: string },
): Promise<Page<AdminProduct>> {
  const { page, pageSize, sort } = query;
  const { items, total } = await repo.listProducts(db, {
    page,
    pageSize,
    sort,
    q: query.q?.trim(),
  });
  return { items: items.map((row) => toAdminProduct(row, storage)), page, pageSize, total };
}

export async function getProduct(db: Db, storage: Storage, id: string): Promise<AdminProduct> {
  const row = await repo.findProduct(db, id);
  if (!row) throw new NotFoundError('Product');
  return toAdminProduct(row, storage);
}

export async function createProduct(
  db: Db,
  storage: Storage,
  input: CreateProduct,
): Promise<AdminProduct> {
  if (input.imageKey) await assertUploadedImage(storage, input.imageKey);
  try {
    return toAdminProduct(await repo.insertProduct(db, input), storage);
  } catch (error) {
    throw asFieldError(error);
  }
}

export async function updateProduct(
  db: Db,
  storage: Storage,
  id: string,
  input: UpdateProduct,
): Promise<AdminProduct> {
  const before = await repo.findProduct(db, id);
  if (!before) throw new NotFoundError('Product');
  if (input.imageKey && input.imageKey !== before.image_key) {
    await assertUploadedImage(storage, input.imageKey);
  }
  try {
    const row = await repo.updateProduct(db, id, input);
    if (!row) throw new NotFoundError('Product');
    return toAdminProduct(row, storage);
  } catch (error) {
    throw asFieldError(error);
  }
}

export async function deleteProduct(db: Db, id: string): Promise<void> {
  if (!(await repo.deleteProduct(db, id))) throw new NotFoundError('Product');
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export async function getSalesStats(
  db: Db,
  cache: Cache,
  ttlSeconds: number,
  query: { groupBy: 'day' | 'category'; from?: string; to?: string },
): Promise<{ stats: SalesStats; hit: boolean }> {
  const { groupBy } = query;
  const to = query.to ?? isoDate(Date.now());
  const from = query.from ?? isoDate(Date.parse(to) - 29 * DAY_MS);
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (days < 1) {
    throw new ValidationError([
      { field: 'from', code: 'range', message: 'must not be after "to"' },
    ]);
  }
  if (days > MAX_RANGE_DAYS) {
    throw new ValidationError([
      { field: 'from', code: 'range', message: `range must be at most ${MAX_RANGE_DAYS} days` },
    ]);
  }

  const { value, hit } = await cache.through(
    `stats:sales:${groupBy}:${from}:${to}`,
    ttlSeconds,
    async (): Promise<SalesStats> => {
      const [rows, totals] = await Promise.all([
        groupBy === 'day' ? repo.salesByDay(db, from, to) : repo.salesByCategory(db, from, to),
        repo.salesTotals(db, from, to),
      ]);
      return {
        groupBy,
        from,
        to,
        rows: rows.map(({ revenue, ...row }) => ({ ...row, revenueCents: revenue })),
        totals: { orders: totals.orders, units: totals.units, revenueCents: totals.revenue },
      };
    },
  );
  return { stats: value, hit };
}
