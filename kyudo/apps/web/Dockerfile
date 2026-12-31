# Kyudo web image (Next.js standalone). Build context: kyudo/apps/web.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_DEMO_MOCKS=0
ENV NEXT_PUBLIC_DEMO_MOCKS=$NEXT_PUBLIC_DEMO_MOCKS
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S kyudo && adduser -S kyudo -G kyudo
COPY --from=build --chown=kyudo:kyudo /app/.next/standalone ./
COPY --from=build --chown=kyudo:kyudo /app/.next/static ./.next/static
USER kyudo
EXPOSE 3000
CMD ["node", "server.js"]
