FROM node:22-bookworm-slim AS source
WORKDIR /app
COPY . .

FROM source AS build
RUN npm ci --workspace=@seatline/identity
RUN npm run build --workspace=@seatline/identity

FROM source AS production
RUN npm ci --omit=dev --workspace=@seatline/identity

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/services/identity
ENV NODE_ENV=production
COPY --from=production --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/services/identity/dist ./dist
COPY --chown=node:node infra/docker/identity/provision-admin.cjs /app/services/identity/provision-admin.cjs
USER node
CMD ["node", "dist/main.js"]
