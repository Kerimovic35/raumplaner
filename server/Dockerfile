# Raumplaner-Dienst: KI + Entwurfs-Speicher (Coolify: Build Pack „Dockerfile“, Dockerfile-Pfad /server/Dockerfile, Port 3000)
FROM node:24-alpine AS bau
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY src ./src
COPY server ./server
COPY tools/build-server.mjs ./tools/
RUN node tools/build-server.mjs

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
COPY --from=bau /app/server/dist/server.mjs ./server.mjs
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/status >/dev/null || exit 1
CMD ["node", "server.mjs"]
