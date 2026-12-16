# The Hub's one image (L9 spec §6, Task 17). Built from the framework's root, from a tagged commit:
#
#   docker build -f deploy/hub/Dockerfile --build-arg NODE_BASE_DIGEST=<sha256 hex of node:22-bookworm-slim> -t org-os-hub .
#
# The base is pinned by digest, and the digest has no default: a build that names none fails instead of taking
# whatever the tag points at today. Pick a node:22-bookworm-slim at 22.13 or later (the private store uses
# node:sqlite) and pass its digest; the server checks the version again at start (carry 4).
#
# No VOLUME line: the platform mounts the data volume (some refuse a VOLUME instruction). The folders the Hub writes
# are set by ORG_OS_PRIVATE_DIR, ORG_OS_BACKUP_DIR, ORG_OS_PORTAL_DIR and ORG_OS_ADMIN_HOME (defaults under /srv), and
# the instance by `hub ... --repo` (default /srv/instance). See env.example and RAILWAY.md.
ARG NODE_BASE_DIGEST

# Build stage: the admin package's dependencies, exactly as locked, and the members' app. (The portal's bundles join
# here once the portal command exists: Task 14.)
FROM node:22-bookworm-slim@sha256:${NODE_BASE_DIGEST} AS build
WORKDIR /build
COPY package.json ./
COPY schemas/ schemas/
COPY scripts/ scripts/
# The shared AT Proto core (line c): imported by the Hub by a relative path; Node's built-ins only.
COPY packages/atproto-core/ packages/atproto-core/
# The show rule and the two toolkit modules it imports (line c, AT 4a): the floor's lists and the record map; no install either.
COPY packages/show-rule/ packages/show-rule/
# The portals engine and its own install (line d), without what only its tests and types need; React is one of its peers, so
# it is kept. The Hub's install below links to this folder and does not install it.
COPY packages/portals/package.json packages/portals/package-lock.json packages/portals/
RUN npm ci --omit=dev --prefix packages/portals --no-audit --no-fund
COPY packages/portals/ packages/portals/
COPY packages/toolkit-framework/src/floor-lists.mjs packages/toolkit-framework/src/record-map.mjs packages/toolkit-framework/src/
WORKDIR /build/packages/admin
COPY packages/admin/package.json packages/admin/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY packages/admin/ ./
RUN npm run build

# Runtime: git and ssh for the instance's clone, a user that is not root, and the server run with tsx as today.
FROM node:22-bookworm-slim@sha256:${NODE_BASE_DIGEST}
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 10001 hub \
 && useradd --uid 10001 --gid hub --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin hub
WORKDIR /opt/org-os
COPY --from=build /build/package.json ./
COPY --from=build /build/schemas/ schemas/
COPY --from=build /build/scripts/ scripts/
COPY --from=build /build/packages/admin/ packages/admin/
COPY --from=build /build/packages/atproto-core/ packages/atproto-core/
COPY --from=build /build/packages/show-rule/ packages/show-rule/
# with its node_modules: production packages only (above); the image is not built when the engine can't reach them
COPY --from=build /build/packages/portals/ packages/portals/
RUN cd packages/portals && node --input-type=module -e "await Promise.all(['yaml', 'react', 'react-dom/server'].map(name => import(name)))"
COPY --from=build /build/packages/toolkit-framework/src/floor-lists.mjs packages/toolkit-framework/src/floor-lists.mjs
COPY --from=build /build/packages/toolkit-framework/src/record-map.mjs packages/toolkit-framework/src/record-map.mjs
# The Hub's server reaches the engine by its name (line d). Once every file the engine reads is in place: the link in
# admin's install came along, and every part the engine's exports list names is imported from admin's folder, as the
# server does, through the Hub's own loader (tsx: the page's parts are .tsx, which plain node does not read). The list is
# read from the link itself, so a part added later is checked too; there is no bare entry. Then one invented page is drawn
# with drawWall, so the image cannot hold an engine whose pages do not draw.
RUN cd packages/admin && test -f node_modules/@org-os/portals/package.json \
 && node --import tsx --input-type=module -e "import { readFileSync } from 'node:fs'; const parts = Object.keys(JSON.parse(readFileSync('node_modules/@org-os/portals/package.json', 'utf8')).exports).filter(part => !part.startsWith('./assets/') && !part.startsWith('./starters/')); if (parts.length < 8) throw new Error('the engine names ' + parts.length + ' parts'); await Promise.all(parts.map(part => import('@org-os/portals' + part.slice(1)))); const { drawWall } = await import('@org-os/portals/page/draw'); const page = drawWall({ name: 'invented', theme: 'plain', copy: { title: 'An invented page', headline: 'Nothing here exists.' }, boards: [] }); if (!page.includes('<header class=\"portal-top\">') || !page.includes('An invented page')) throw new Error('the engine did not draw its page')"
# Hosted by default; the proxy in front sets the client's address (ORG_OS_TRUST_PROXY); the deploy key and the backup
# public key are read-only files the platform provides (GIT_SSH_COMMAND names the key; override it to where yours is).
ENV ORG_OS_HOSTED=1 \
    ORG_OS_TRUST_PROXY=on \
    ORG_OS_ADMIN_HOME=/srv/state \
    GIT_SSH_COMMAND="ssh -i /run/secrets/deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/run/secrets/known_hosts"
USER hub
WORKDIR /opt/org-os/packages/admin
EXPOSE 4680
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4680)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["node", "node_modules/.bin/tsx", "scripts/hub.ts"]
CMD ["serve"]
