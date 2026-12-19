FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache tzdata && mkdir -p /data && chown node:node /data
COPY server.mjs ./
COPY src ./src
COPY public ./public
ENV HOST=0.0.0.0 DATA_DIR=/data PORT=8080 TZ=Asia/Shanghai
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
