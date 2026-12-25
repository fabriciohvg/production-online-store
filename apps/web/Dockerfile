# syntax=docker/dockerfile:1
# Build context: the repository root.
ARG NODE_IMAGE=node:26.15.1-trixie-slim
FROM ${NODE_IMAGE} AS dev
ENV NG_CLI_ANALYTICS=false
WORKDIR /app
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @shop/web...
COPY packages/contracts packages/contracts
COPY apps/web apps/web
WORKDIR /app/apps/web
CMD ["pnpm", "ng", "serve", "--host", "0.0.0.0", "--proxy-config", "proxy.conf.json", "--poll", "1000"]

FROM dev AS build
RUN pnpm ng build

FROM nginx:1.30.9-alpine AS prod
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist/web/browser /usr/share/nginx/html
