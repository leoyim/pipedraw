# syntax=docker/dockerfile:1

# ───────────── Build stage ─────────────
FROM node:22-alpine AS builder
WORKDIR /app

# Install dependencies from lockfiles (native modules are resolved per platform)
COPY server/package*.json server/
RUN npm --prefix server ci

COPY web/package*.json web/
RUN npm --prefix web ci

# Copy sources
COPY server/tsconfig.json server/
COPY server/src server/src
COPY web/tsconfig.json web/
COPY web/vite.config.ts web/
COPY web/index.html web/
COPY web/public web/public
COPY web/src web/src

# Build backend (TypeScript -> server/dist) and frontend (Vite -> web/dist)
RUN npm --prefix server run build && npm --prefix web run build

# ───────────── Runtime stage ─────────────
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=7400

# Only production server dependencies are needed at runtime
COPY server/package*.json server/
RUN npm --prefix server ci --omit=dev

COPY --from=builder /app/server/dist server/dist
COPY --from=builder /app/web/dist web/dist

RUN chown -R node:node /app
USER node

EXPOSE 7400

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:7400/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/server.js"]
