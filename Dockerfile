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
ENV OCR_ENABLED=true
ENV OCR_PYTHON_PATH=/app/.venv-rapidocr/bin/python
ENV OCR_SCRIPT_PATH=scripts/rapidocr-card-ocr.py
ENV OCR_TIMEOUT_MS=120000
ENV OCR_MIN_SCORE=0.5
COPY --from=builder /app ./
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgl1 \
    python3-venv \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@latest --activate \
  && python3 -m venv .venv-rapidocr \
  && .venv-rapidocr/bin/python -m pip install --no-cache-dir --upgrade pip \
  && .venv-rapidocr/bin/python -m pip install --no-cache-dir -r scripts/requirements-rapidocr.txt
EXPOSE 3000
CMD ["sh", "-lc", "node scripts/wait-for-mysql.mjs && pnpm db:init && pnpm run start"]
