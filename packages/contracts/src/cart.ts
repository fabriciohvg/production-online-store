import Type, { type Static } from 'typebox';
import { Uuid } from './common.ts';

export const CartItem = Type.Object({
  productId: Uuid,
  name: Type.String(),
  slug: Type.String(),
  priceCents: Type.Integer(),
  stock: Type.Integer(),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  quantity: Type.Integer(),
});
export type CartItem = Static<typeof CartItem>;

export const Cart = Type.Object({
  version: Type.Integer(),
  items: Type.Array(CartItem),
  totalCents: Type.Integer(),
});
export type Cart = Static<typeof Cart>;

export const PutCartItem = Type.Object(
  {
    quantity: Type.Integer({ minimum: 1, maximum: 99 }),
    expectedVersion: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type PutCartItem = Static<typeof PutCartItem>;

export const DeleteCartItemQuery = Type.Object({ expectedVersion: Type.Integer({ minimum: 0 }) });
