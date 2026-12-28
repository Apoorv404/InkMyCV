# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --no-audit --no-fund
COPY client/ client/
COPY shared/ shared/
ARG VITE_SUPPORT_URL
ARG RENDER_EXTERNAL_URL
ARG VITE_SITE_URL
ARG GOOGLE_SITE_VERIFICATION
RUN npm run build

FROM debian:bookworm-slim AS reviewer
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3-venv
COPY review/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/review && \
    /opt/review/bin/pip install --no-cache-dir -r /tmp/requirements.txt

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates chromium chromium-sandbox fonts-liberation fonts-noto-core python3 tini \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --workspace=server --omit=dev --no-audit --no-fund && npm cache clean --force
ADD --checksum=sha256:700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7 --chmod=0644 https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt /app/supabase.crt
COPY --from=build /app/client/dist/ client/dist/
COPY server/src/ server/src/
COPY shared/ shared/
COPY --from=reviewer /opt/review /opt/review
COPY review/*.py review/
RUN /opt/review/bin/python -B -c "import review.host, review.app"
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 INKMYCV_DB=postgres \
    INKMYCV_PDF_CONCURRENCY=1 \
    INKMYCV_CHROME_PATH=/usr/bin/chromium PGSSLROOTCERT=/app/supabase.crt
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "-g", "--"]
CMD ["/opt/review/bin/python", "-B", "-m", "review.host"]
