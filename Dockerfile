# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json tsconfig.json ./
COPY apps/ apps/
COPY packages/ packages/
RUN npm ci
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /opt/arena
ENV NODE_ENV=production \
    LOBBY_HOST=0.0.0.0 \
    LOBBY_PORT=8080 \
    LOBBY_STATIC_DIR=/opt/arena/web
COPY --from=build /src/dist/lobby.mjs ./lobby.mjs
COPY --from=build /src/apps/web-p2p/dist ./web
# ws é a única dependência externa do sinalizador e é JavaScript puro.
COPY --from=build /src/node_modules/ws ./node_modules/ws
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.LOBBY_PORT + '/health').then(r => { if (!r.ok) process.exitCode = 1; }).catch(() => { process.exitCode = 1; })"]
CMD ["node", "lobby.mjs"]
