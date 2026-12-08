FROM docker.io/library/node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global pnpm@12.21.0 && pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
COPY editor ./editor
RUN pnpm build && pnpm prune --prod

FROM docker.io/library/node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production BUILDER_DATA_DIR=/app/data
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY editor ./editor
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg imagemagick && rm -rf /var/lib/apt/lists/* && install -d -o node -g node /app/data
USER node
CMD ["node", "dist/main.js"]
