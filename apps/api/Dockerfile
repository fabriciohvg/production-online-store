# syntax=docker/dockerfile:1
# Build context: the repository root.
ARG NODE_IMAGE=node:26.15.1-trixie-slim
FROM ${NODE_IMAGE} AS base
WORKDIR /app
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/

FROM base AS dev
RUN pnpm install --frozen-lockfile --filter @shop/api...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
WORKDIR /app/apps/api
USER node
CMD ["node", "--watch", "src/server.ts"]

FROM dev AS build
USER root
RUN node build.ts

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --filter @shop/api

FROM ${NODE_IMAGE} AS prod
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/package.json ./
USER node
CMD ["node", "--enable-source-maps", "dist/server.js"]
