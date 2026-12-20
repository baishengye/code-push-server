FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/bin ./bin
COPY package.json ./
COPY sql/postgres.sql ./sql/postgres.sql
COPY locales ./locales
COPY public ./public
COPY views ./views
RUN mkdir -p /data/storage /data/tmp && chown -R node:node /data
USER node
EXPOSE 3000
CMD ["node", "bin/www.js"]
