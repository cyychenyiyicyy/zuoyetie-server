FROM node:24-alpine
WORKDIR /app
RUN mkdir -p /data && chown node:node /data
COPY server.mjs ./
COPY src ./src
COPY public ./public
ENV HOST=0.0.0.0 DATA_DIR=/data PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
