# Night Shift as a headless Host, in a container.
#
#   docker build -f deploy/Dockerfile -t nightshift .
#   docker run -d --name nightshift --hostname nightshift \
#     -p 127.0.0.1:3000:3000 -v nightshift:/data \
#     -e NIGHTSHIFT_HOST_ADDRESSES=https://nightshift.example.com nightshift
#
# Build it from the root of the repository. The first stage compiles the
# `nightshift` binary (web UI, migrations and libsql inside), the second
# runs it. See docs/deploy/ for a proxy with TLS in front.
#
# The Host's name is NIGHTSHIFT_DEVICE_NAME, else the host name. A host name
# that is the container id gives the domain of the first Host address.
#
# Knowledge search finds by meaning out of the box: Night Shift starts the
# image's Ollama itself and downloads NIGHTSHIFT_EMBEDDING_MODEL into the
# volume (/data/ollama) on its first start, about 640 MB. While it embeds,
# Ollama takes about 1 GB of memory. OLLAMA_HOST=<address> uses another
# Ollama instead, NIGHTSHIFT_OLLAMA=off finds by words only.
#
# CI publishes the second stage as xiduzo/nightshift on Docker Hub and as
# ghcr.io/xiduzo/nightshift (.github/workflows/docker.yml). It holds Night
# Shift, git, ssh, jq, curl and Ollama (on the CPU): no agent CLIs, no vendor
# tools. Build your own image on it with the CLIs your flows use
# (docs/deploy/README.md, "Add your tools").

# The web build runs Vite on Node: Vite's prerender does not run under Bun alone.
FROM node:22-bookworm-slim AS build
COPY --from=oven/bun:1.4.4 /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx
WORKDIR /src
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts \
	&& bun run postinstall
# The version baked into the binary. The desktop build uses the same
# variable. Unset uses 0.1.0.
ARG NIGHTSHIFT_VERSION
RUN bun run --cwd apps/server build:binary \
	&& cp "apps/server/dist/bin/nightshift-linux-$(uname -m | sed 's/x86_64/x64/;s/aarch64/arm64/')" /nightshift

# Wolfi, not Debian: Wolfi rebuilds its packages as soon as upstream fixes a
# vulnerability, Debian leaves many for later. It is glibc, so the binary (which
# holds its own Bun) runs as is. `apk upgrade` takes the fixes Wolfi has made
# since its own image. The images built on this one add tools with `apk add`.
FROM cgr.dev/chainguard/wolfi-base:latest AS runtime
# git for the projects and their worktrees, ssh for git remotes over SSH.
# jq and curl for the built-in kits: the GitHub and knowledge kits read JSON
# with jq, the web and Confluence kits fetch with curl. ollama and its CPU
# runner (about 70 MB) for search by meaning: Night Shift runs `ollama serve`
# as its child, no second container and no entrypoint script. tini is
# process 1: it collects the processes that an agent leaves behind, so
# they do not stay in the process table as zombies.
# The `bun` user (uid 1000) stays, for the images built on this one. No file
# keeps a setuid or setgid bit: no program lets `bun` become root.
RUN apk upgrade --no-cache \
	&& apk add --no-cache git openssh-client jq curl ollama ollama-cpu tini \
	&& addgroup -g 1000 bun \
	&& adduser -u 1000 -G bun -D -s /bin/sh bun \
	&& find / -xdev -perm /6000 -type f -exec chmod a-s {} + \
	&& mkdir -p /data \
	&& chown bun:bun /data
COPY --from=build /nightshift /usr/local/bin/nightshift

USER bun
WORKDIR /home/bun
# NIGHTSHIFT_EMBEDDING_MODEL: the model search by meaning downloads and uses.
# Override it with -e, or pick another on the Settings page (that wins).
# Anonymous usage. An empty value sends to the team ingest, the default in
# @nightshift/telemetry. A build arg with a URL sends there instead.
# NIGHTSHIFT_USAGE=off at run time sends nothing.
ARG NIGHTSHIFT_USAGE_ENDPOINT
ENV NIGHTSHIFT_DATA_DIR=/data \
	PORT=3000 \
	NIGHTSHIFT_HOST=on \
	NIGHTSHIFT_EMBEDDING_MODEL=qwen3-embedding:0.6b \
	NIGHTSHIFT_USAGE_ENDPOINT=${NIGHTSHIFT_USAGE_ENDPOINT}
VOLUME /data
EXPOSE 3000
# Healthy while Night Shift's heartbeat in the database is fresh. It reads
# the database in NIGHTSHIFT_DATA_DIR, not HTTP: a Night Shift whose timers
# stopped still answers HTTP. Docker Swarm (and Dokploy) replaces an
# unhealthy container. Plain Docker and Docker Compose only mark it
# unhealthy. The start period covers the database setup and the runs it
# picks up again.
HEALTHCHECK --interval=30s --timeout=10s --start-period=2m --retries=3 \
	CMD ["nightshift", "health"]
ENTRYPOINT ["tini", "--", "nightshift"]
CMD ["serve"]
