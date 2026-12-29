# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# The cache survives a changed lockfile, and a stalled download is retried after 30 seconds instead of 5 minutes.
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund --prefer-offline --fetch-timeout=30000 --fetch-retries=5

# Runs migrations, the sample seed and the scheduler. It has the full toolchain but no build output.
FROM deps AS tools
ENV NODE_ENV=production
COPY . .
RUN npx prisma generate && chown -R node:node /app
USER node
CMD ["npm", "run", "scheduler"]

FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1 BUILD_STANDALONE=1
COPY . .
RUN npm run build

# The website: only the files that Next.js traced as needed.
FROM node:22-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/config ./config
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
