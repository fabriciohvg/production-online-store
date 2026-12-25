import Type, { type Static } from 'typebox';
import { PageQuery, pageOf, Timestamp, Uuid } from './common.ts';

export const Category = Type.Object({
  id: Uuid,
  parentId: Type.Union([Uuid, Type.Null()]),
  name: Type.String(),
  slug: Type.String(),
  depth: Type.Integer({ description: '0 for top-level categories' }),
});
export type Category = Static<typeof Category>;

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'rating'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const ProductSummary = Type.Object({
  id: Uuid,
  name: Type.String(),
  slug: Type.String(),
  priceCents: Type.Integer(),
  stock: Type.Integer(),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  ratingAvg: Type.Number(),
  ratingCount: Type.Integer(),
});
export type ProductSummary = Static<typeof ProductSummary>;

export const ProductDetail = Type.Object({
  ...ProductSummary.properties,
  description: Type.String(),
  category: Type.Union([
    Type.Object({ id: Uuid, name: Type.String(), slug: Type.String() }),
    Type.Null(),
  ]),
  createdAt: Timestamp,
});
export type ProductDetail = Static<typeof ProductDetail>;

export const ProductListQuery = Type.Object({
  cursor: Type.Optional(Type.String({ maxLength: 300 })),
  limit: Type.Integer({ minimum: 1, maximum: 100, default: 24 }),
  q: Type.Optional(Type.String({ maxLength: 100 })),
  category: Type.Optional(
    Type.String({ maxLength: 120, description: 'Category slug; includes subcategories' }),
  ),
  minPrice: Type.Optional(
    Type.Integer({ minimum: 0, maximum: 2_147_483_647, description: 'In cents' }),
  ),
  maxPrice: Type.Optional(
    Type.Integer({ minimum: 0, maximum: 2_147_483_647, description: 'In cents' }),
  ),
  sort: Type.Unsafe<ProductSort>(Type.String({ enum: [...PRODUCT_SORTS], default: 'newest' })),
});
export type ProductListQuery = Static<typeof ProductListQuery>;

export const ProductList = Type.Object({
  items: Type.Array(ProductSummary),
  nextCursor: Type.Union([Type.String(), Type.Null()]),
});
export type ProductList = Static<typeof ProductList>;

export const Review = Type.Object({
  id: Uuid,
  rating: Type.Integer(),
  body: Type.String(),
  authorName: Type.String(),
  createdAt: Timestamp,
});
export type Review = Static<typeof Review>;
export const ReviewPage = pageOf(Review);
export const ReviewQuery = PageQuery;

export const CreateReview = Type.Object(
  {
    rating: Type.Integer({ minimum: 1, maximum: 5 }),
    body: Type.String({ minLength: 3, maxLength: 2000 }),
  },
  { additionalProperties: false },
);
export type CreateReview = Static<typeof CreateReview>;
