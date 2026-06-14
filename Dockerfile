FROM node:22-bookworm AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
COPY scripts/patch-next-wechat-compat.mjs ./scripts/patch-next-wechat-compat.mjs
RUN corepack enable && corepack prepare pnpm@latest --activate && pnpm install --frozen-lockfile

FROM node:22-bookworm AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV DATABASE_URL=mysql://root:password@127.0.0.1:3306/word_cards
ENV OPEN_SOURCE_SINGLE_USER=true
ENV APP_BASE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=http://localhost:3000
RUN corepack enable && corepack prepare pnpm@latest --activate && pnpm run build

FROM node:22-bookworm AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV OPEN_SOURCE_SINGLE_USER=true
ENV LOCAL_APP_DATA_DIR=/app/data
ENV LOCAL_APP_SETTINGS_PATH=/app/data/app-settings.json
COPY --from=builder /app ./
RUN corepack enable && corepack prepare pnpm@latest --activate
EXPOSE 3000
CMD ["sh", "-lc", "node scripts/wait-for-mysql.mjs && pnpm db:init && pnpm run start"]
