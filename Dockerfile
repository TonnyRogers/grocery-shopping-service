# syntax=docker/dockerfile:1

# Multi-stage build: um único Dockerfile serve DEV (hot reload) e PRODUÇÃO
# (imagem mínima, só dependências de runtime, usuário sem privilégios).
ARG NODE_VERSION=24

# ---------- base ----------
FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app

# ---------- deps: todas as dependências (cache de camada pelo lockfile) ----------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---------- development: usado pelo docker-compose (src montado como volume) ----------
FROM deps AS development
ENV NODE_ENV=development
COPY . .
EXPOSE 3333
CMD ["npm", "run", "dev"]

# ---------- build: compila TypeScript -> JavaScript ----------
FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---------- prod-deps: apenas dependências de runtime ----------
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---------- production ----------
FROM node:${NODE_VERSION}-alpine AS production
ENV NODE_ENV=production
WORKDIR /app
# Arquivos pertencem ao root e são somente leitura para o processo (usuário "node").
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3333}/health/live" || exit 1
# Node como PID 1 recebe o SIGTERM diretamente (graceful shutdown em src/main/server.ts).
CMD ["node", "dist/main/server.js"]
