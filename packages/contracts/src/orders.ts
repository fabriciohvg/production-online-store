import Type, { type Static } from 'typebox';
import { pageOf, Timestamp, Uuid } from './common.ts';

export const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const OrderStatus = Type.Unsafe<OrderStatus>(Type.String({ enum: [...ORDER_STATUSES] }));

export const OrderSummary = Type.Object({
  id: Uuid,
  status: OrderStatus,
  totalCents: Type.Integer(),
  itemCount: Type.Integer(),
  createdAt: Timestamp,
});
export type OrderSummary = Static<typeof OrderSummary>;
export const OrderPage = pageOf(OrderSummary);

export const OrderItem = Type.Object({
  productId: Uuid,
  productName: Type.String(),
  quantity: Type.Integer(),
  unitPriceCents: Type.Integer(),
});
export type OrderItem = Static<typeof OrderItem>;

export const Order = Type.Object({
  id: Uuid,
  status: OrderStatus,
  totalCents: Type.Integer(),
  createdAt: Timestamp,
  items: Type.Array(OrderItem),
});
export type Order = Static<typeof Order>;

export const CreateOrderHeaders = Type.Object({
  'idempotency-key': Type.String({ minLength: 8, maxLength: 100 }),
});

/** Payload of each `status` event on GET /api/orders/:id/events. */
export interface OrderStatusEvent {
  orderId: string;
  status: OrderStatus;
  at: string;
}
