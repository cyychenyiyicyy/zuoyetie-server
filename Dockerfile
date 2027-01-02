# Multi-stage build bundling the Unified Zero-CDN Flutter Web app alongside Central Control Server
ARG WEB_REPO=https://github.com/cyychenyiyicyy/zuoyetie.git
ARG WEB_REF=1592fdfb115e0e49f8fcabb7c0577e672e6c4f61
ARG FLUTTER_VERSION=3.50.1

FROM ubuntu:24.04 AS web-builder
ARG WEB_REPO
ARG WEB_REF
ARG FLUTTER_VERSION
ENV DEBIAN_FRONTEND=noninteractive
ENV DASH__SUPPRESS_ANALYTICS=true
ENV CI=true
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git unzip xz-utils python3 python3-fonttools brotli \
    && rm -rf /var/lib/apt/lists/* \
    && git config --global --add safe.directory '*'
RUN git -c advice.detachedHead=false clone --depth 1 --branch "$FLUTTER_VERSION" \
      https://github.com/flutter/flutter.git /opt/flutter
ENV PATH="/opt/flutter/bin:${PATH}"
WORKDIR /src
WORKDIR /src/zuoyetie
RUN git init -q && git fetch --depth 1 "$WEB_REPO" "$WEB_REF" && git checkout -q --detach FETCH_HEAD
RUN bash tool/build_web.sh

FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache tzdata && mkdir -p /data && chown node:node /data
COPY server.mjs ./
COPY src ./src
COPY public ./public
COPY --from=web-builder /src/zuoyetie/build/web ./public/app
ENV HOST=0.0.0.0 DATA_DIR=/data PORT=8080 TZ=Asia/Shanghai
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
