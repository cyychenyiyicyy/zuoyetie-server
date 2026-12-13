FROM debian:bookworm-slim AS board
RUN apt-get update && apt-get install -y --no-install-recommends git curl unzip xz-utils ca-certificates libglu1-mesa python3-fonttools
RUN git clone --quiet --depth 1 --branch 3.50.1 https://github.com/flutter/flutter.git /opt/flutter
ENV PATH=/opt/flutter/bin:$PATH CI=true FLUTTER_SUPPRESS_ANALYTICS=true
WORKDIR /src
COPY web.ref /tmp/web.ref
RUN git init -q && git fetch --depth 1 https://github.com/cyychenyiyicyy/zuoyetie.git "$(cat /tmp/web.ref)" && git checkout --detach FETCH_HEAD && bash tool/build_web.sh

FROM node:24-alpine
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=board /src/build/web /app/web
COPY server.mjs ./
ENV HOST=0.0.0.0 DATA_DIR=/data WEB_ROOT=/app/web
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
