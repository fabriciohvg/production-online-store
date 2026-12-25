# Online store

A general-purpose store built to practise full-stack skills: Angular 22, Fastify 5, PostgreSQL 19 and
Better Auth, in one pnpm monorepo that runs under Docker Compose.

## Start

You need Docker Desktop, and nothing else.

```bash
cp .env.example .env
```

```bash
docker compose run --rm api pnpm db:seed
```

```bash
docker compose up
```

The seed command also starts the database and runs the migrations. It loads 100k products, 300k reviews
and 50k orders in about half a minute. Running it again clears all data first.

Open <http://localhost:4200> and sign in as `admin@shop.test` or `user@shop.test`, password `password123`.
The API documentation is at <http://localhost:4200/api/docs>.

If port 5432 or 3000 is in use, change `DB_PORT` or `API_PORT` in `.env`. On Windows, clone the repository
inside WSL 2. File changes on a Windows drive do not reach `node --watch` in the containers.

## Commands

| Command                                           | What it does                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| `docker compose run --rm test`                    | API tests against a real Postgres, in their own database               |
| `docker compose run --rm --no-deps web pnpm test` | Component tests                                                        |
| `docker compose exec api pnpm db:explain`         | Query plans for pagination and search ([results](docs/query-plans.md)) |
| `docker compose up --build`                       | Needed after changing dependencies or files outside `src`              |
| `docker compose --profile prod up --build`        | Production build behind nginx, on <http://localhost:8080>              |
| `docker compose --profile "*" down`               | Stops everything. Add `--volumes` to delete the data too               |

Stop the development stack before starting the production one: both workers would work on the same orders.

For editor support, `pnpm lint` and `pnpm typecheck`, install Node 26 and pnpm 12, then run `pnpm install`.

## Layout

- `packages/contracts`: TypeBox schemas. The API validates with them, and both apps take their types from them.
- `apps/api`: one folder per feature in `src/modules`. Routes handle HTTP, services hold rules and
  transactions, repositories hold SQL.
- `apps/web`: `core` (session, cart, interceptor, guards), `features` (pages), `ui` (shared pieces).

## Where to look

| Topic                                  | File                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| Cursor pagination, whitelisted sorting | `apps/api/src/modules/catalog/repository.ts`                                    |
| Checkout: locking, stock, idempotency  | `apps/api/src/modules/orders/service.ts`                                        |
| Cart version check and 409             | `apps/api/src/modules/cart/service.ts`                                          |
| Optimistic cart and rollback           | `apps/web/src/app/core/cart-store.ts`                                           |
| Outbox worker with `SKIP LOCKED`       | `apps/api/src/lib/outbox.ts`                                                    |
| `LISTEN/NOTIFY` and SSE                | `apps/api/src/plugins/order-events.ts`, `apps/api/src/modules/orders/events.ts` |
| Presigned uploads                      | `apps/api/src/lib/storage.ts`, `apps/api/src/modules/uploads/service.ts`        |
| Error format, and errors in forms      | `apps/api/src/plugins/errors.ts`, `apps/web/src/app/ui/server-errors.ts`        |

To see loading and error states, use the "Simulate" controls in the page footer, or send `X-Debug-Delay: 1500`
or `X-Debug-Fail: 503`. Both work only in development.

## Before a real deployment

This setup is for one computer. A real one needs HTTPS, its own secrets, storage that is not on `localhost`
(also in the Content-Security-Policy in `apps/web/nginx.conf`), email verification and a payment provider.
