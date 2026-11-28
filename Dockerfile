# Game server image: Node server (TypeScript via tsx) + the built client + the question bank.
FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN pnpm install --frozen-lockfile
COPY shared shared
COPY client client
RUN pnpm --filter @glitchquiz/client exec vite build
# Runtime deps only: the server and the shared package it imports
RUN rm -rf node_modules */node_modules && pnpm install --prod --frozen-lockfile --filter "@glitchquiz/server..."

FROM node:24-slim
ENV NODE_ENV=production STATIC_DIR=/app/client/dist QUESTIONS_DIR=/app/questions PORT=8080
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/shared ./shared
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server/node_modules ./server/node_modules
COPY server/package.json ./server/
COPY server/src ./server/src
COPY questions ./questions
USER node
WORKDIR /app/server
EXPOSE 8080
CMD ["node", "--import", "tsx", "src/main.ts"]
