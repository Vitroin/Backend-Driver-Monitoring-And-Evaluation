# ---------- Stage 1: install all dependencies + build ----------
FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

COPY . .
RUN bun run build

# ---------- Stage 2: install production dependencies only ----------
FROM oven/bun:1-alpine AS deps
WORKDIR /app

COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --production

# ---------- Stage 3: production runtime ----------
FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

# don't run as root
USER node

EXPOSE 3000

# "healthy" once the API answers
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -q --spider "http://127.0.0.1:${PORT:-3000}/api-json" || exit 1

CMD ["node", "dist/main.js"]
