# Passwork Bridge: one process serves the API and the built site.
# The runtime image has no shell and no package manager. Nothing in it names a
# domain, and BRIDGE_OFFICIAL_INSTANCE is not set: a self-hosted copy leaves it
# unset, and the official site sets it when the container starts.
#
# Both stages are Debian 13 with the same Node, so a dependency with a native
# binary built in the first runs in the second. Distroless images for Debian 12
# stopped receiving fixes. Base images are pinned by the multi-arch index
# digest: a digest does not follow its tag, so a Node security release means a
# new tag, a new digest and a rebuild (docs/SECURITY.md, "Dependencies").

FROM node:22.24.0-trixie-slim@sha256:8aab0e10f343ab58893adc2250a47ec2bd1d3bf0d255e2d971a3045abbaea4e1 AS build

WORKDIR /app
RUN chown node:node /app
USER 1000:1000

COPY --chown=node:node package.json package-lock.json tsconfig.base.json ./
COPY --chown=node:node shared/package.json shared/contract.d.ts shared/
COPY --chown=node:node server/package.json server/tsconfig.json server/tsconfig.build.json server/
COPY --chown=node:node server/src server/src
COPY --chown=node:node server/scripts server/scripts
COPY --chown=node:node docs/agents.md docs/agents.md
COPY --chown=node:node docs/legal docs/legal
COPY --chown=node:node web/package.json web/tsconfig.json web/vite.config.ts web/index.html web/
COPY --chown=node:node web/public web/public
COPY --chown=node:node web/src web/src

# No package runs an install script: the toolchain's native parts come as
# platform packages from the lock file. The second install replaces the tree
# with the server's production dependencies.
RUN npm ci --ignore-scripts --no-audit --no-fund \
 && npm run build \
 && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --workspace server \
 && mkdir -m 700 /app/blobs

FROM gcr.io/distroless/nodejs22-debian13:nonroot@sha256:985b7a195968208e02e7af9713e0941b395b71a0cc861f218991076a73a28533

ENV NODE_ENV=production \
    BRIDGE_HOST=0.0.0.0 \
    BRIDGE_PORT=8080 \
    BRIDGE_PUBLIC_DIR=/app/web/dist

# The files belong to root and are only readable by the process, so it cannot
# change its own code even where the container's file system is writable.
# COPY --from keeps the owner of the build stage (node, 1000) unless told otherwise.
WORKDIR /app
COPY --from=build --chown=0:0 /app/package.json ./package.json
COPY --from=build --chown=0:0 /app/node_modules ./node_modules
COPY --from=build --chown=0:0 /app/server/package.json ./server/package.json
COPY --from=build --chown=0:0 /app/server/dist ./server/dist
COPY --from=build --chown=0:0 /app/shared ./shared
COPY --from=build --chown=0:0 /app/web/dist ./web/dist
# The directory for the chunks of files (BRIDGE_BLOB_DIR, a volume in docker/compose.yaml). A volume mounted here takes
# its owner and mode from it. COPY leaves the directory 0755, so it is closed again: only the service user can read
# or write it, which is what the server requires before it starts.
COPY --from=build --chown=65532:65532 /app/blobs /var/lib/bridge/blobs
USER 0
RUN ["/nodejs/bin/node", "-e", "require('node:fs').chmodSync('/var/lib/bridge/blobs', 0o700)"]

# No shell in this image: the check is the Node binary, on the port the server listens on.
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:'+(process.env.BRIDGE_PORT||'8080')+'/api/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"]

EXPOSE 8080
USER 65532:65532
CMD ["server/dist/main.js"]

# Last, so that a new revision or date does not rebuild the layers above.
ARG VERSION=0.0.0
ARG REVISION=unknown
ARG CREATED=1970-01-01T00:00:00Z
LABEL org.opencontainers.image.title="Passwork Bridge" \
      org.opencontainers.image.description="Zero-knowledge one-time sharing of passwords, secrets and files" \
      org.opencontainers.image.url="https://passwork.pro/bridge/" \
      org.opencontainers.image.source="https://github.com/passwork-europe/bridge" \
      org.opencontainers.image.documentation="https://github.com/passwork-europe/bridge/blob/main/docs/self-hosting.md" \
      org.opencontainers.image.vendor="Passwork" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.created="$CREATED"
