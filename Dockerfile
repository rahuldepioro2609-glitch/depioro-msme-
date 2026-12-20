# Depioro: one container runs the API and serves the built web app on the same address.
# Build:  docker build -t depioro .
# Run:    docker run -p 4000:4000 --env-file server/.env -e NODE_ENV=production depioro

# ---------- build ----------
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# install dependencies first so this layer is cached between code changes
COPY server/package.json server/package-lock.json server/
COPY web/package.json web/package-lock.json web/
RUN npm --prefix server ci && npm --prefix web ci

COPY packages/shared packages/shared
COPY server server
COPY web web
RUN ./server/node_modules/.bin/tsc -p packages/shared/tsconfig.json \
 && mkdir -p server/node_modules/@depioro \
 && ln -sfn ../../../packages/shared server/node_modules/@depioro/shared
RUN cd server && npx prisma generate && npm run build
RUN npm --prefix web run build
# drop build-only tools, then regenerate the database client for the slimmed node_modules
RUN cd server && npm prune --omit=dev && npx prisma generate \
 && mkdir -p node_modules/@depioro \
 && ln -sfn ../../../packages/shared node_modules/@depioro/shared

# ---------- run ----------
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/server/package.json server/
COPY --from=build /app/server/node_modules server/node_modules
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/prisma server/prisma
COPY --from=build /app/web/dist web/dist

WORKDIR /app/server
EXPOSE 4000
# apply migrations and sync any post-migration schema additions, then start
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node_modules/.bin/prisma db push --skip-generate --accept-data-loss && exec node dist/index.js"]
