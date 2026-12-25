import Type, { type Static } from 'typebox';
import { ProductSummary } from './catalog.ts';
import { PageQuery, pageOf, Timestamp, Uuid } from './common.ts';

export const ADMIN_PRODUCT_SORTS = [
  'name',
  '-name',
  'priceCents',
  '-priceCents',
  'stock',
  '-stock',
  'createdAt',
  '-createdAt',
] as const;
export type AdminProductSort = (typeof ADMIN_PRODUCT_SORTS)[number];

export const AdminProductQuery = Type.Object({
  ...PageQuery.properties,
  q: Type.Optional(Type.String({ maxLength: 100 })),
  sort: Type.Unsafe<AdminProductSort>(
    Type.String({ enum: [...ADMIN_PRODUCT_SORTS], default: '-createdAt' }),
  ),
});

export const AdminProduct = Type.Object({
  ...ProductSummary.properties,
  description: Type.String(),
  categoryId: Type.Union([Uuid, Type.Null()]),
  imageKey: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type AdminProduct = Static<typeof AdminProduct>;
export const AdminProductPage = pageOf(AdminProduct);

const productFields = {
  name: Type.String({
    minLength: 2,
    maxLength: 200,
    pattern: '\\S',
    description: 'must not be blank',
  }),
  slug: Type.String({
    minLength: 2,
    maxLength: 220,
    pattern: '^[a-z0-9]+(-[a-z0-9]+)*$',
    description: 'must use lowercase letters, numbers and single hyphens',
  }),
  description: Type.String({ maxLength: 5000 }),
  priceCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  stock: Type.Integer({ minimum: 0, maximum: 1_000_000 }),
  categoryId: Type.Union([Uuid, Type.Null()]),
  imageKey: Type.Union([Type.String({ maxLength: 300 }), Type.Null()]),
};

export const CreateProduct = Type.Object(
  { ...productFields, imageKey: Type.Optional(productFields.imageKey) },
  { additionalProperties: false },
);
export type CreateProduct = Static<typeof CreateProduct>;

export const UpdateProduct = Type.Partial(Type.Object(productFields), {
  additionalProperties: false,
  minProperties: 1,
});
export type UpdateProduct = Static<typeof UpdateProduct>;

export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const PresignUpload = Type.Object(
  {
    contentType: Type.Unsafe<(typeof IMAGE_CONTENT_TYPES)[number]>(
      Type.String({ enum: [...IMAGE_CONTENT_TYPES] }),
    ),
    contentLength: Type.Integer({ minimum: 1, maximum: MAX_IMAGE_BYTES }),
  },
  { additionalProperties: false },
);
export type PresignUpload = Static<typeof PresignUpload>;

export const PresignedUpload = Type.Object({
  key: Type.String(),
  url: Type.String(),
  publicUrl: Type.String(),
  expiresInSeconds: Type.Integer(),
});
export type PresignedUpload = Static<typeof PresignedUpload>;

export const SalesQuery = Type.Object({
  groupBy: Type.Unsafe<'day' | 'category'>(
    Type.String({ enum: ['day', 'category'], default: 'day' }),
  ),
  from: Type.Optional(Type.String({ format: 'date' })),
  to: Type.Optional(Type.String({ format: 'date' })),
});

export const SalesRow = Type.Object({
  label: Type.String({ description: 'ISO date or category name' }),
  orders: Type.Integer(),
  units: Type.Integer(),
  revenueCents: Type.Integer(),
});
export type SalesRow = Static<typeof SalesRow>;

export const SalesStats = Type.Object({
  groupBy: Type.Unsafe<'day' | 'category'>(Type.String()),
  from: Type.String(),
  to: Type.String(),
  rows: Type.Array(SalesRow),
  totals: Type.Object({
    orders: Type.Integer(),
    units: Type.Integer(),
    revenueCents: Type.Integer(),
  }),
});
export type SalesStats = Static<typeof SalesStats>;
