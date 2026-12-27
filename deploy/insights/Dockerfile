# Night Shift Insights: the admin UI and the ingest listener.
#
#   docker build -f deploy/insights/Dockerfile -t nightshift-insights .
#
# Build it from the root of the repository. The first stage builds the
# admin UI and puts the server in one file. The second holds only those and
# the database migrations. The process reads
# DATABASE_URL and BETTER_AUTH_SECRET at start. Do not put a secret here.
#
# The admin UI listens on 8787. Ingest listens on 8788. In Compose, set
# INSIGHTS_INGEST_HOST=0.0.0.0 so the Collector can reach ingest. Do not
# publish port 8788.

# The UI build runs Vite on Node, as the Host image does.
FROM node:22-bookworm-slim AS build
COPY --from=oven/bun:1.4.4 /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx
WORKDIR /src
COPY . .
# `bun build` writes this value into the server. Without it, the server looks
# for Vite and serves no page.
ENV NODE_ENV=production
RUN bun install --frozen-lockfile --ignore-scripts \
	&& bun run --cwd apps/insights build \
	&& bun build apps/insights/src/main.ts --target bun --outfile /app/server/main.js \
	&& cp -R apps/insights/dist /app/dist \
	&& cp -R packages/insights/src/migrate/migrations /app/server/migrations

FROM oven/bun:1.4.4 AS runtime
COPY --from=build /app /app
WORKDIR /app
ENV NODE_ENV=production
USER bun
EXPOSE 8787 8788
# The admin UI answers while the process runs. Dokploy replaces an
# unhealthy container. Compose only marks it unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
	CMD ["bun", "-e", "const res = await fetch('http://127.0.0.1:8787/'); process.exit(res.ok ? 0 : 1)"]
CMD ["bun", "server/main.js"]
