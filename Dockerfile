FROM node:24-alpine
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY server.mjs ./
ENV HOST=0.0.0.0 DATA_DIR=/data
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
