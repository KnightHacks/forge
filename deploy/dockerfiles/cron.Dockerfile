# syntax=docker/dockerfile:1.7

FROM node:24.22.1-bookworm-slim AS tools
RUN npm install --global pnpm@9.12.1 turbo@2.8.11
WORKDIR /app

FROM tools AS pruner
COPY . .
RUN turbo prune @forge/cron --docker

FROM tools AS builder
ENV CI=1
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=forge-pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY --from=pruner /app/out/full/ .
RUN --mount=type=cache,id=forge-pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm --config.node-linker=isolated --filter @forge/cron deploy --prod /prod

FROM postgres:16-bookworm AS postgres
FROM node:24.22.1-bookworm-slim AS runner
RUN apt-get update && apt-get install -y --no-install-recommends libpq5 libreadline8 liblz4-1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=postgres /usr/lib/postgresql/16/bin/pg_dump /usr/lib/postgresql/16/bin/pg_restore /usr/lib/postgresql/16/bin/createdb /usr/lib/postgresql/16/bin/dropdb /usr/local/bin/
RUN pg_dump --version && pg_restore --version && createdb --version && dropdb --version
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder --chown=node:node /prod/ ./
USER node
CMD ["./node_modules/.bin/tsx", "src/index.ts"]
