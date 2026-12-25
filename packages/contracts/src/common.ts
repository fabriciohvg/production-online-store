import Type, { type Static, type TSchema } from 'typebox';

export const Uuid = Type.String({ format: 'uuid' });
export const Timestamp = Type.String({ format: 'date-time' });

export const ProblemFieldError = Type.Object({
  field: Type.String({ description: 'Dotted path of the invalid field' }),
  code: Type.String(),
  message: Type.String(),
});
export type ProblemFieldError = Static<typeof ProblemFieldError>;

/** The only error shape the API returns (RFC 9457 problem details). */
export const Problem = Type.Object({
  type: Type.String(),
  title: Type.String(),
  status: Type.Integer(),
  detail: Type.Optional(Type.String()),
  requestId: Type.String(),
  errors: Type.Optional(Type.Array(ProblemFieldError)),
  /** Current server state, sent with a 409 so the client can replace its stale copy. */
  current: Type.Optional(Type.Unknown()),
});
export type Problem = Static<typeof Problem>;

export const PageQuery = Type.Object({
  page: Type.Integer({ minimum: 1, maximum: 100_000, default: 1 }),
  pageSize: Type.Integer({ minimum: 1, maximum: 100, default: 20 }),
});

export const pageOf = <T extends TSchema>(item: T) =>
  Type.Object({
    items: Type.Array(item),
    page: Type.Integer(),
    pageSize: Type.Integer(),
    total: Type.Integer(),
  });

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
